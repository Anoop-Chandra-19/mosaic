import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Version, VersionMeta } from '@shared/types/db';
import type { ResumeData } from '@shared/types/resume';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import { makeResume, makeResumeWithLines } from '@/lib/proposals/__tests__/proposalFixtures';

const storedVersions = vi.hoisted(() => ({ list: [] as VersionMeta[], doc: null as unknown }));
vi.mock('@/stores/templateStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/templateStore')>()),
  readVersionHistory: async () => storedVersions.list,
  readVersion: async (id: string) => ({
    ...storedVersions.list.find((version) => version.id === id),
    doc: storedVersions.doc,
  }),
}));

const { useResumeStore } = await import('@/stores/resumeStore');
const { useProposalStore } = await import('@/stores/proposalStore');
const { createAgentToolRun } = await import('../tool-run/agentToolRun');
const { runAgentTool } = await import('../runAgentTool');
const { acceptProposals, discardRunProposals, rejectProposals } =
  await import('../../../suggestions/proposals/proposalActions');

const [B1, B2, B3] = makeResume().sections[0].items[0].bullets.map((bullet) => bullet.text);

const openDraft = (doc: ResumeData, templateId = 't1', rev = 3) =>
  useResumeStore.getState().loadDraft({ templateId, doc, rev });

const stagedSuggestions = () => useProposalStore.getState().byTemplate.t1 ?? [];
/** The active version of each staged suggestion. In these tests each one has only one version. */
const stagedVersions = () => stagedSuggestions().map(readActiveVersion);
const stagedChanges = () => stagedVersions().map((version) => version.change);

/** The resume with one bullet's text changed, as an edit since the read would leave it. */
function withBulletText(bulletId: string, text: string): ResumeData {
  const doc = makeResume();
  for (const entry of doc.sections[0].items) {
    for (const bullet of entry.bullets) if (bullet.id === bulletId) bullet.text = text;
  }
  return doc;
}

/** The resume with one bullet left off the page. */
function withBulletHidden(bulletId: string): ResumeData {
  const doc = makeResume();
  for (const entry of doc.sections[0].items) {
    for (const bullet of entry.bullets) if (bullet.id === bulletId) bullet.selected = false;
  }
  return doc;
}

let run = createAgentToolRun('Tighten my bullets');

beforeEach(() => {
  useProposalStore.setState({ byTemplate: {} });
  openDraft(makeResume());
  run = createAgentToolRun('Tighten my bullets');
});

const callTool = (name: string, args: unknown = {}) => runAgentTool(run, name, args);
const readTheResume = () => callTool('read_document');

describe('arguments that are not an object', () => {
  const NOT_AN_OBJECT = 'The arguments were not a JSON object, so the tool did not run.';

  it('refuses text that would not parse, even for a tool that needs no arguments', async () => {
    const result = await callTool('read_document', '{"}Rewrite the bullet. Rewrite the');
    expect(result.isError).toBe(true);
    expect(result.content).toContain(NOT_AN_OBJECT);
    expect(result.content).not.toContain('## Experience');
  });

  it('refuses a list, and suggests nothing', async () => {
    await readTheResume();
    const result = await callTool('propose_rewrite', [{ id: 'b1', text: 'Led billing' }]);
    expect(result.isError).toBe(true);
    expect(result.content).toContain(NOT_AN_OBJECT);
    expect(stagedSuggestions()).toEqual([]);
  });

  it('runs a call that has no arguments at all', async () => {
    const result = await callTool('read_document', null);
    expect(result.isError).toBe(false);
    expect(result.content).toContain('## Experience (s1)');
  });
});

describe('read_document', () => {
  it('gives the draft with handles, and where the draft stood', async () => {
    const result = await readTheResume();
    expect(result.isError).toBe(false);
    expect(result.draft).toEqual({ templateId: 't1', rev: 3 });
    expect(result.content).toContain('## Experience (s1)');
    expect(result.content).toContain(
      '### Backend Engineer, Harbor Freight Labs · 2021 – 2024 (e1)'
    );
    expect(result.content).toContain('- b2: Reduced p99 latency from 18% to 3% of requests');
    expect(result.content).toContain('### Intern, Lantern Maps (e2)');
  });

  it("keeps a bullet's handle across reads, whatever moves", async () => {
    await readTheResume();
    const doc = makeResume();
    doc.sections[0].items[0].bullets.reverse();
    openDraft(doc, 't1', 4);
    expect((await readTheResume()).content).toMatch(/- b3: Wrote[^\n]*\n- b2: Reduced/);
  });

  it('gives lines sections and their lines handles, and marks what is hidden', async () => {
    const doc = makeResumeWithLines();
    doc.sections[0].items[0].bullets[0].selected = false;
    doc.sections[2].items[1].selected = false;
    openDraft(doc);
    const { content } = await readTheResume();
    expect(content).toContain('- b1 (hidden): Assisted');
    expect(content).toContain('## Summary (s2)\n- l1: Backend engineer for six years.');
    expect(content).toContain('## Skills (s3)\n- l2: Go, Python, Postgres\n- l3 (hidden): Docker');
  });

  it('says so when no resume is open', async () => {
    useResumeStore.getState().loadDraft(null);
    expect(await readTheResume()).toMatchObject({ isError: true, draft: null });
  });
});

describe('the propose tools', () => {
  it('refuse until the resume is read', async () => {
    const result = await callTool('propose_rewrite', { id: 'b1', text: 'Led billing' });
    expect(result).toMatchObject({
      isError: true,
      content: expect.stringContaining('read_document'),
    });
    expect(stagedSuggestions()).toEqual([]);
  });

  it('stage a rewrite against the text the run read', async () => {
    await readTheResume();
    const result = await callTool('propose_rewrite', {
      id: 'b1',
      text: 'Helped migrate billing to Postgres',
      reason: 'Shorter',
    });
    expect(result).toMatchObject({ isError: false, content: expect.stringContaining('b1') });
    expect(stagedSuggestions()[0].source).toBe('rewrite');
    expect(stagedVersions()[0]).toMatchObject({
      reason: 'Shorter',
      requestText: 'Tighten my bullets',
      change: {
        kind: 'rewrite',
        place: { bulletId: 'b1' },
        before: 'Assisted in migrating billing to Postgres',
      },
    });
  });

  it('refuse a bullet the user edited since the read, with the fix', async () => {
    await readTheResume();
    openDraft(withBulletText('b1', 'Migrated billing to Postgres'), 't1', 4);
    const result = await callTool('propose_rewrite', { id: 'b1', text: 'Led billing' });
    expect(result).toMatchObject({
      isError: true,
      content: expect.stringContaining('Read it again'),
    });
  });

  it('refuse when another resume is open than the one read', async () => {
    await readTheResume();
    openDraft(makeResume(), 't2');
    expect((await callTool('propose_select', { id: 'b1', show: false })).content).toContain(
      'Another resume is open'
    );
  });

  it('name an unknown handle', async () => {
    await readTheResume();
    const result = await callTool('propose_rewrite', { id: 'b9', text: 'x' });
    expect(result.content).toContain('No bullet "b9"');
  });

  it('need the wording without a number for a {{?}} gap', async () => {
    await readTheResume();
    expect(
      (await callTool('propose_rewrite', { id: 'b3', text: 'Cut pages by {{?}}%' })).isError
    ).toBe(true);
    await callTool('propose_rewrite', {
      id: 'b3',
      text: 'Wrote the runbook that cut pages by {{?}}%',
      withoutNumber: 'Wrote the runbook for payments',
    });
    expect(stagedChanges()[0]).toMatchObject({
      gap: { withoutNumber: 'Wrote the runbook for payments' },
    });
  });

  it('replace a term in every bullet holding it, one suggestion each', async () => {
    await readTheResume();
    const result = await callTool('propose_replace_everywhere', {
      find: 'for the',
      replace: 'for our',
    });
    expect(result.isError).toBe(false);
    expect(stagedChanges()).toMatchObject([
      { place: { bulletId: 'b3' }, after: 'Wrote the on-call runbook for our payments team' },
      { place: { bulletId: 'b4' }, after: 'Built tile caching for our Oslo office' },
    ]);
    expect(stagedSuggestions().map((proposal) => proposal.source)).toEqual(['replace', 'replace']);
  });

  it('rename every use in a bullet, never inside a word, and say when no bullet has it', async () => {
    await readTheResume();
    await callTool('propose_replace_everywhere', { find: 'the', replace: 'our' });
    expect(stagedChanges()).toMatchObject([
      { place: { bulletId: 'b3' }, after: 'Wrote our on-call runbook for our payments team' },
      { place: { bulletId: 'b4' }, after: 'Built tile caching for our Oslo office' },
    ]);
    expect(
      (await callTool('propose_replace_everywhere', { find: 'Post', replace: 'x' })).content
    ).toContain('in no bullet');
    expect(
      (await callTool('propose_replace_everywhere', { find: 'Kafka', replace: 'x' })).content
    ).toContain('in no bullet');
  });

  it('split where the second bullet starts', async () => {
    await readTheResume();
    await callTool('propose_split', { bulletId: 'b2', secondStartsWith: 'from 18%' });
    expect(stagedChanges()[0]).toMatchObject({
      kind: 'split',
      at: 'Reduced p99 latency '.length,
    });
  });

  it('merge neighbours in one entry, and only those', async () => {
    await readTheResume();
    expect(
      (await callTool('propose_merge', { firstBulletId: 'b3', secondBulletId: 'b4', text: 'x' }))
        .content
    ).toContain('one entry');
    await callTool('propose_merge', {
      firstBulletId: 'b1',
      secondBulletId: 'b2',
      text: 'Moved billing to Postgres and cut p99 latency',
    });
    expect(stagedChanges()[0]).toMatchObject({
      kind: 'merge',
      firstId: 'b1',
      secondId: 'b2',
    });
  });

  it("reorder entries, or an entry's bullets, finding the list from the handles", async () => {
    await readTheResume();
    await callTool('propose_reorder', { order: ['e2', 'e1'] });
    await callTool('propose_reorder', { order: '["b3","b1","b2"]' });
    expect(stagedChanges()).toMatchObject([
      { kind: 'reorder', place: { unit: 'items', sectionId: 's1' }, after: ['e2', 'e1'] },
      { kind: 'reorder', place: { unit: 'bullets', entryId: 'e1' }, after: ['b3', 'b1', 'b2'] },
    ]);
  });

  it('merge two bullets given in the other order, saying so', async () => {
    await readTheResume();
    const result = await callTool('propose_merge', {
      firstBulletId: 'b3',
      secondBulletId: 'b2',
      text: 'Cut p99 latency and wrote the runbook',
    });
    expect(result.content).toMatch(/^Took them in the order they sit: b2, then b3\.\n/);
    expect(stagedChanges()[0]).toMatchObject({ firstId: 'b2', secondId: 'b3' });
  });

  it('refuse a merge of bullets apart or in two entries, with the facts', async () => {
    await readTheResume();
    const merge = async (firstBulletId: string, secondBulletId: string) =>
      (await callTool('propose_merge', { firstBulletId, secondBulletId, text: 'x' })).content;
    expect(await merge('b3', 'b4')).toBe(
      'b3 is in e1 and b4 is in e2. propose_merge joins two bullets next to each other in one entry.'
    );
    expect(await merge('b1', 'b3')).toBe(
      "b1 and b3 aren't next to each other: e1's bullets are b1, b2, b3. propose_merge joins two bullets next to each other in one entry."
    );
  });

  it('give a split that can be read two ways back, listing both', async () => {
    openDraft(withBulletText('b2', 'Cut latency, cut costs and cut waste'));
    await readTheResume();
    expect(
      (await callTool('propose_split', { bulletId: 'b2', secondStartsWith: 'cut' })).content
    ).toBe(
      'That can be read two ways: "Cut latency," and "cut costs and cut waste", or "Cut latency, cut costs and" and "cut waste". Say which.'
    );
  });
});

describe('the order compiler', () => {
  const reorder = (...order: string[]) => callTool('propose_reorder', { order });

  it('reads a path written before the list as the list', async () => {
    await readTheResume();
    const result = await reorder('e1', 'b3', 'b1', 'b2');
    expect(result.content).toBe(
      "Took order as e1's bullets: b3, b1, b2.\ne1: suggested. Checks: none."
    );
    expect(stagedChanges()).toMatchObject([
      { place: { unit: 'bullets', entryId: 'e1' }, after: ['b3', 'b1', 'b2'] },
    ]);
  });

  it('reorders items that sit side by side among their own places', async () => {
    await readTheResume();
    await reorder('b3', 'b2');
    expect(stagedChanges()[0]).toMatchObject({ after: ['b1', 'b3', 'b2'] });
  });

  it('stages each list that changes', async () => {
    await readTheResume();
    await reorder('e2', 'e1', 'b2', 'b1', 'b3');
    expect(stagedChanges()).toMatchObject([
      { place: { unit: 'items' }, after: ['e2', 'e1'] },
      { place: { unit: 'bullets' }, after: ['b2', 'b1', 'b3'] },
    ]);
  });

  it('changes the waiting order of a list it orders again, and removes it when the order is put back', async () => {
    await readTheResume();
    await reorder('b3', 'b1', 'b2');
    // This starts from the order the run just suggested, without another read.
    expect((await reorder('b2', 'b1')).content).toContain('e1: suggested. Checks: none.');
    expect(stagedChanges()).toMatchObject([
      { before: ['b1', 'b2', 'b3'], after: ['b3', 'b2', 'b1'] },
    ]);

    expect(await reorder('b1', 'b2', 'b3')).toMatchObject({
      content: 'e1: the order is the user’s own again, so no new order is suggested now.',
      isError: false,
    });
    expect(stagedSuggestions()).toEqual([]);
    expect([...run.stagedIds]).toEqual([]);
  });

  it('refuses a new order that leaves out a visible item between, naming it', async () => {
    await readTheResume();
    expect((await reorder('b3', 'b1')).content).toBe(
      "In e1's bullets, b2 sits between b3, b1, so their new order can be read more than one way. e1's bullets holds b1, b2, b3: give all of them in the new order."
    );
    expect(stagedSuggestions()).toEqual([]);
  });

  it('keeps a hidden item the order leaves out after the one it follows, and says so', async () => {
    openDraft(withBulletHidden('b2'));
    await readTheResume();
    expect((await reorder('b3', 'b1')).content).toBe(
      "Took order as e1's bullets: b3, b1, b2 (hidden).\ne1: suggested. Checks: none."
    );
    expect(stagedChanges()).toMatchObject([
      { before: ['b1', 'b2', 'b3'], after: ['b3', 'b1', 'b2'] },
    ]);
  });

  it('keeps hidden items in a row together, and still refuses when a visible one is left out too', async () => {
    const doc = makeResume();
    const { bullets } = doc.sections[0].items[0];
    for (const id of ['x1', 'x2', 'x3'])
      bullets.push({ id, text: `Shipped ${id}`, selected: true });
    bullets[1].selected = false;
    bullets[2].selected = false;
    openDraft(doc);
    const [b1, b2, b3, x1, x2, x3] = bullets.map((bullet) => bullet.id);
    await readTheResume();
    const handleOf = (id: string) => run.handles.handleById.get(id)!;

    const refused = await reorder(handleOf(x2), handleOf(b1));
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('(hidden)');

    await reorder(...[x2, x1, b1].map(handleOf));
    expect(stagedChanges()).toMatchObject([{ after: [x2, x1, b1, b2, b3, x3] }]);
  });

  it('answers an order that changes nothing, and a handle given twice', async () => {
    await readTheResume();
    expect(await reorder('b1', 'b2', 'b3')).toMatchObject({
      content: 'e1: nothing changed. Already in that order.',
      isError: false,
    });
    expect((await reorder('b1', 'b1', 'b2')).content).toBe(
      'b1 is in order twice. order names each one once.'
    );
  });
});

describe('the rules every change goes through', () => {
  it('says nothing changed when no word differs, or it already shows', async () => {
    await readTheResume();
    const answers = [
      await callTool('propose_rewrite', {
        id: 'b1',
        text: 'Assisted in  migrating billing to Postgres ',
      }),
      await callTool('propose_select', { id: 'b1', show: true }),
    ];
    expect(answers.map(({ content, isError }) => ({ content, isError }))).toEqual([
      { content: 'b1: nothing changed. It already reads that.', isError: false },
      { content: 'b1: nothing changed. Already on the page.', isError: false },
    ]);
    expect(stagedSuggestions()).toEqual([]);
  });

  it('says a repeat of a waiting suggestion changes nothing', async () => {
    await readTheResume();
    const rewrite = { id: 'b3', text: 'Wrote the payments runbook' };
    await callTool('propose_rewrite', rewrite);
    expect(await callTool('propose_rewrite', rewrite)).toMatchObject({
      content: 'b3: nothing changed. It already reads that.',
      isError: false,
    });
    expect(stagedSuggestions()).toHaveLength(1);
  });

  it('refuse an entry in a lines section, naming the sections that hold entries', async () => {
    openDraft(makeResumeWithLines());
    await readTheResume();
    expect((await callTool('propose_entry', { sectionId: 's3', title: 'Go' })).content).toBe(
      's3 holds lines, not entries; propose_add adds a line. The sections that hold entries are s1.'
    );
  });

  it('refuse a new entry’s bullet with a number to fill, and keep it when propose_add adds it to the entry', async () => {
    await readTheResume();
    const refused = await callTool('propose_entry', {
      sectionId: 's1',
      title: 'Mentor',
      bullets: ['Mentored {{?}} new engineers'],
    });
    expect(refused).toMatchObject({ isError: true });
    expect(refused.content).toContain('propose_add into the new entry, with withoutNumber');
    expect(stagedSuggestions()).toEqual([]);

    const made = await callTool('propose_entry', { sectionId: 's1', title: 'Mentor' });
    const [entryHandle] = made.content.match(/\be\d+\b/) ?? [];
    await callTool('propose_add', {
      into: entryHandle,
      text: 'Mentored {{?}} new engineers',
      withoutNumber: 'Mentored new engineers',
    });
    const [entry] = stagedVersions();
    const bulletId =
      entry.newContentIds?.kind === 'entry' ? entry.newContentIds.entry.bulletIds[0] : '';
    expect(entry.change).toMatchObject({
      bullets: ['Mentored {{?}} new engineers'],
      gaps: { [bulletId]: { withoutNumber: 'Mentored new engineers' } },
    });
    expect(entry.flags).toEqual([{ kind: 'unfilledGap', words: ['{{?}}'], textId: bulletId }]);
  });
});

describe('the propose tools, showing and placing', () => {
  it('hide a bullet, taking "false" as false', async () => {
    await readTheResume();
    await callTool('propose_select', { id: 'b2', show: 'false' });
    expect(stagedChanges()[0]).toMatchObject({ kind: 'select', selected: false });
  });

  it('draft a new entry with only the facts given', async () => {
    await readTheResume();
    await callTool('propose_entry', {
      sectionId: 's1',
      after: 'e1',
      title: 'Volunteer',
      organization: 'Code for Portland',
      location: '',
      bullets: ['Mapped bus stops for the transit app'],
    });
    expect(stagedChanges()[0]).toEqual({
      kind: 'entry',
      sectionId: 's1',
      afterEntryId: 'e1',
      frame: { title: 'Volunteer', organization: 'Code for Portland' },
      bullets: ['Mapped bus stops for the transit app'],
    });
  });

  it('place a new entry last when after is left out, and first with "start"', async () => {
    await readTheResume();
    await callTool('propose_entry', { sectionId: 's1', title: 'Volunteer' });
    await callTool('propose_entry', { sectionId: 's1', after: 'start', title: 'Founder' });
    expect(stagedChanges()).toMatchObject([{ afterEntryId: 'e2' }, { afterEntryId: undefined }]);
    expect((await callTool('propose_entry', { sectionId: 's1', after: 'e7' })).content).toBe(
      'No entry "e7". Use an entry handle from the resume, such as e1.'
    );
  });
});

describe('the propose tools, on lines, entries and sections', () => {
  beforeEach(() => openDraft(makeResumeWithLines()));

  it('rewrite a line, and point a heading to propose_rename', async () => {
    await readTheResume();
    await callTool('propose_rewrite', { id: 'l2', text: 'Go, Python, PostgreSQL' });
    expect(stagedChanges()[0]).toEqual({
      kind: 'rewrite',
      place: { unit: 'line', sectionId: 's3', lineId: 'l2' },
      before: 'Go, Python, Postgres',
      after: 'Go, Python, PostgreSQL',
    });
    expect((await callTool('propose_rewrite', { id: 's2', text: 'About' })).content).toBe(
      '"s2" doesn\'t fit id. id: The bullet or line to rewrite; for a section\'s heading, use propose_rename. A bullet or line handle from the resume, such as b1 or l1.'
    );
  });

  it("rename a section's heading", async () => {
    await readTheResume();
    await callTool('propose_rename', { sectionId: 's1', label: 'Work history' });
    expect(stagedSuggestions()[0].source).toBe('rename');
    expect(stagedChanges()[0]).toEqual({
      kind: 'rename',
      sectionId: 's1',
      before: 'Experience',
      after: 'Work history',
    });
  });

  it('hide a line, an entry or a section, with what the user sees of it', async () => {
    await readTheResume();
    for (const id of ['l3', 'e2', 's2']) await callTool('propose_select', { id, show: false });
    expect(stagedChanges()).toMatchObject([
      { place: { unit: 'line', lineId: 'l3' }, before: 'Docker, Terraform' },
      { place: { unit: 'entry', entryId: 'e2' }, before: 'Intern, Lantern Maps' },
      { place: { unit: 'section', sectionId: 's2' }, before: 'Summary' },
    ]);
  });

  it("reorder the sections, or a section's lines", async () => {
    await readTheResume();
    await callTool('propose_reorder', { order: ['s3', 's1', 's2'] });
    await callTool('propose_reorder', { order: ['l3', 'l2'] });
    expect(stagedChanges()).toMatchObject([
      { place: { unit: 'sections' }, before: ['s1', 's2', 's3'], after: ['s3', 's1', 's2'] },
      { place: { unit: 'items', sectionId: 's3' }, after: ['l3', 'l2'] },
    ]);
  });

  it('replace a term in lines too, never in a heading', async () => {
    await readTheResume();
    await callTool('propose_replace_everywhere', { find: 'Postgres', replace: 'PostgreSQL' });
    expect(stagedChanges()).toMatchObject([
      { place: { bulletId: 'b1' }, after: 'Assisted in migrating billing to PostgreSQL' },
      { place: { lineId: 'l2' }, after: 'Go, Python, PostgreSQL' },
    ]);
    expect(
      (await callTool('propose_replace_everywhere', { find: 'Skills', replace: 'Tools' })).content
    ).toContain('in no bullet or line');
  });
});

describe('propose_add', () => {
  beforeEach(async () => {
    openDraft(makeResumeWithLines());
    await readTheResume();
  });

  const E1_BULLETS = { unit: 'bullet', sectionId: 's1', entryId: 'e1' };
  const NEW_BULLET = 'Mentored two interns on the payments team';

  it('adds a bullet last in an entry and answers with its handle', async () => {
    const result = await callTool('propose_add', { into: 'e1', text: NEW_BULLET });
    expect(result.content).toContain('a new bullet in e1: suggested. It is b5.');
    expect(stagedSuggestions()[0].source).toBe('add');
    expect(stagedChanges()[0]).toMatchObject({
      kind: 'add',
      place: E1_BULLETS,
      afterId: 'b3',
      text: NEW_BULLET,
    });
  });

  it('places a bullet first with "start", and after a handle of the same list', async () => {
    await callTool('propose_add', { into: 'e1', after: 'start', text: NEW_BULLET });
    await callTool('propose_add', { into: 'e1', after: 'b1', text: 'Reviewed billing code' });
    expect(stagedChanges()).toMatchObject([{ afterId: null }, { afterId: 'b1' }]);
  });

  it('takes the words of one bullet as the bullet to go after, and says so', async () => {
    const result = await callTool('propose_add', { into: 'e1', after: B2, text: NEW_BULLET });
    expect(result.content).toContain(`Took ${JSON.stringify(B2)} as "b2".`);
    expect(stagedChanges()[0]).toMatchObject({ afterId: 'b2' });
  });

  it('refuses a handle of another list, naming the handles the list holds', async () => {
    const result = await callTool('propose_add', { into: 'e1', after: 'b4', text: NEW_BULLET });
    expect(result).toEqual(
      expect.objectContaining({
        isError: true,
        content: "b4 isn't in e1's bullets, which holds b1, b2, b3.",
      })
    );
    expect(stagedSuggestions()).toEqual([]);
  });

  it('adds a line to a section that holds lines', async () => {
    const result = await callTool('propose_add', { into: 's3', after: 'l2', text: 'Kafka, Redis' });
    expect(result.content).toContain('a new line in s3: suggested. It is l4.');
    expect(stagedChanges()[0]).toEqual({
      kind: 'add',
      place: { unit: 'line', sectionId: 's3' },
      afterId: 'l2',
      text: 'Kafka, Redis',
    });
  });

  it('refuses a section that holds several entries, naming them and propose_entry', async () => {
    const result = await callTool('propose_add', { into: 's1', text: NEW_BULLET });
    expect(result).toMatchObject({
      isError: true,
      content:
        's1 holds entries, e1, e2. A new bullet goes into one of them, and propose_entry makes a new entry.',
    });
  });

  it('takes a section with one entry as that entry, and says so', async () => {
    const doc = makeResumeWithLines();
    doc.sections[0].items.pop();
    openDraft(doc, 't1', 4);
    await readTheResume();
    const result = await callTool('propose_add', { into: 's1', text: NEW_BULLET });
    expect(result.content).toContain('Took s1 as its one entry, e1.');
    expect(result.target).toEqual({
      kind: 'place',
      section: 'Experience',
      entry: 'Harbor Freight Labs',
    });
    expect(stagedChanges()[0]).toMatchObject({ place: E1_BULLETS, afterId: 'b3' });
  });

  it('adds an item to a line that lists things, as a rewrite of the line, and answers with the line', async () => {
    const result = await callTool('propose_add', { into: 'l2', after: 'Go', text: 'Rust' });
    expect(result.content).toContain('l2: suggested. It reads: "Go, Rust, Python, Postgres".');
    expect(stagedSuggestions()[0].source).toBe('add');
    expect(stagedChanges()[0]).toMatchObject({
      kind: 'rewrite',
      place: { unit: 'line', sectionId: 's3', lineId: 'l2' },
      before: 'Go, Python, Postgres',
      after: 'Go, Rust, Python, Postgres',
    });
  });

  it('changes nothing when the line already lists the item', async () => {
    const result = await callTool('propose_add', { into: 'l2', text: 'Python' });
    expect(result).toMatchObject({
      isError: false,
      content: 'l2: nothing changed. It already reads that.',
    });
    expect(stagedSuggestions()).toEqual([]);
  });

  it('refuses a line with no separator, and an item to go after that the line does not list', async () => {
    expect((await callTool('propose_add', { into: 'l1', text: 'Rust' })).content).toBe(
      'l1 has no separator ("," "·" "|" "/" ";"), so it isn\'t a list. propose_rewrite changes it.'
    );
    expect(
      (await callTool('propose_add', { into: 'l2', after: 'Java', text: 'Rust' })).content
    ).toBe('"Java" isn\'t an item of l2, which reads: "Go, Python, Postgres".');
  });

  it('changes nothing when the list already has the text, naming the handle that has it', async () => {
    const result = await callTool('propose_add', { into: 'e1', text: B2 });
    expect(result).toMatchObject({
      isError: false,
      content: 'a new bullet in e1: nothing changed. It is already there, as b2.',
    });
    await callTool('propose_add', { into: 'e1', text: NEW_BULLET });
    const repeated = await callTool('propose_add', { into: 'e1', text: NEW_BULLET });
    expect(repeated.content).toContain('It is already there, as b5.');
    expect(stagedSuggestions()).toHaveLength(1);
  });

  it('lets the new bullet be rewritten by its handle, which changes the same suggestion', async () => {
    await callTool('propose_add', { into: 'e1', text: NEW_BULLET });
    await callTool('propose_rewrite', { id: 'b5', text: 'Mentored two interns' });
    expect(stagedChanges()).toMatchObject([{ kind: 'add', text: 'Mentored two interns' }]);
  });

  it('keeps the wording without a number for text with a gap, and refuses a gap without one', async () => {
    const text = 'Cut build time by {{?}}%';
    expect((await callTool('propose_add', { into: 'e1', text })).content).toContain(
      'give withoutNumber too'
    );
    await callTool('propose_add', { into: 'e1', text, withoutNumber: 'Cut build time' });
    expect(stagedChanges()[0]).toMatchObject({
      kind: 'add',
      text,
      gap: { withoutNumber: 'Cut build time' },
    });
  });
});

describe("checking the model's work", () => {
  it('tells the model what the checks noticed, and the result only where our code wrote it', async () => {
    await readTheResume();
    const plain = await callTool('propose_rewrite', {
      id: 'b3',
      text: 'Wrote the payments on-call runbook',
    });
    expect(plain.content).toBe('b3: suggested. Checks: none.');
    const replaced = await callTool('propose_replace_everywhere', {
      find: 'caching',
      replace: 'caches',
    });
    expect(replaced.content).toBe(
      'b4: suggested. It reads: "Built tile caches for the Oslo office". Checks: none.'
    );
    const bigger = await callTool('propose_rewrite', {
      id: 'b1',
      text: 'Led migrating billing to Postgres',
    });
    expect(bigger.content).toContain('sound bigger than the original');
  });

  it('sends a doubled word back once, then stages the second try flagged', async () => {
    await readTheResume();
    const doubled = {
      id: 'b2',
      text: 'Reduced reduce p99 latency from 18% to 3% of requests',
    };
    const first = await callTool('propose_rewrite', doubled);
    expect(first).toMatchObject({
      isError: true,
      content: expect.stringContaining('Propose it again'),
    });
    expect(stagedSuggestions()).toEqual([]);

    const second = await callTool('propose_rewrite', doubled);
    expect(second.isError).toBe(false);
    expect(stagedVersions()[0].flags.map((flag) => flag.kind)).toContain('doubledWords');
  });

  it('checks each change against the run’s earlier suggestions, without reading again', async () => {
    await readTheResume();
    await callTool('propose_rewrite', { id: 'b3', text: 'Wrote the payments runbook' });
    await callTool('propose_select', { id: 'b3', show: false });
    await callTool('propose_rewrite', { id: 'b3', text: 'Wrote the on-call runbook' });
    expect(stagedChanges()).toMatchObject([
      { kind: 'rewrite', before: B3, after: 'Wrote the on-call runbook' },
      { kind: 'select', place: { bulletId: 'b3' } },
    ]);
    expect([...run.stagedIds]).toEqual(stagedSuggestions().map((proposal) => proposal.id));
  });
});

describe('the working copy', () => {
  const waitingRewrite = { id: 'b1', text: 'Migrated billing to Postgres' };

  it('shows a waiting suggestion in the read, marked, with the user’s text on a was: line', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    await callTool('propose_select', { id: 'b3', show: false });
    const { content } = await readTheResume();
    expect(content).toContain('(the draft, with suggestions)');
    expect(content).toContain(`- b1 (suggested): Migrated billing to Postgres\n  was: ${B1}`);
    expect(content).toContain(`- b3 (hidden, suggested): ${B3}`);
    expect(content).toContain(`- b2: ${B2}`);
  });

  it('changes the waiting suggestion when its text is rewritten again, and removes it when the user’s text is put back', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    const again = await callTool('propose_rewrite', {
      id: 'b1',
      text: 'Moved billing to Postgres',
    });
    expect(again).toMatchObject({
      isError: false,
      content: expect.stringContaining('b1: suggested.'),
    });
    expect(stagedChanges()).toMatchObject([
      { kind: 'rewrite', before: B1, after: 'Moved billing to Postgres' },
    ]);

    const undone = await callTool('propose_rewrite', { id: 'b1', text: B1 });
    expect(undone).toMatchObject({
      isError: false,
      content: 'b1: it reads as the user wrote it again, so nothing is suggested for it now.',
    });
    expect(stagedSuggestions()).toEqual([]);
    expect([...run.stagedIds]).toEqual([]);
    expect((await readTheResume()).content).toContain(`- b1: ${B1}`);
  });

  it('puts an earlier run’s suggestion back as it was when the run that changed it is discarded', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    const laterRun = createAgentToolRun('Shorter.', run);
    await runAgentTool(laterRun, 'propose_rewrite', { id: 'b1', text: 'Moved billing' });
    await runAgentTool(laterRun, 'propose_rewrite', { id: 'b3', text: 'Wrote the runbook' });
    expect(stagedChanges()).toMatchObject([
      { after: 'Moved billing' },
      { after: 'Wrote the runbook' },
    ]);

    discardRunProposals([...laterRun.stagedIds], [...laterRun.suggestionsBeforeRun.values()]);

    expect(stagedChanges()).toMatchObject([{ before: B1, after: waitingRewrite.text }]);
  });

  it('removes a suggestion the run made and then changed when the run is discarded', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    await callTool('propose_rewrite', { id: 'b1', text: 'Moved billing' });

    discardRunProposals([...run.stagedIds], [...run.suggestionsBeforeRun.values()]);

    expect(stagedSuggestions()).toEqual([]);
  });

  it('rewords one bullet of a waiting split inside the split’s suggestion', async () => {
    await readTheResume();
    await callTool('propose_split', { bulletId: 'b2', secondStartsWith: 'from 18%' });
    await callTool('propose_rewrite', { id: 'b5', text: 'Took it from 18% to 3% of requests' });
    expect(stagedChanges()).toMatchObject([
      { kind: 'split', halves: ['Reduced p99 latency', 'Took it from 18% to 3% of requests'] },
    ]);
    const { content } = await readTheResume();
    expect(content).toContain('- b5 (suggested, new): Took it from 18% to 3% of requests');
  });

  it('gives a split’s second half and a new entry’s bullets handles, in the answer and the read', async () => {
    await readTheResume();
    const split = await callTool('propose_split', {
      bulletId: 'b2',
      secondStartsWith: 'from 18%',
    });
    expect(split.content).toContain(
      '"Reduced p99 latency" (b2) and "from 18% to 3% of requests" (b5)'
    );
    const entry = await callTool('propose_entry', {
      sectionId: 's1',
      title: 'Mentor',
      bullets: ['Mentored new engineers'],
    });
    expect(entry.content).toContain('It is e3, with bullets b6.');

    const rewritten = await callTool('propose_rewrite', { id: 'b6', text: 'Mentored engineers' });
    expect(rewritten.isError).toBe(false);
    const { content } = await readTheResume();
    expect(content).toContain('- b5 (suggested, new): from 18% to 3% of requests');
    expect(content).toContain('### Mentor (suggested, new) (e3)');
    expect(content).toContain('- b6 (suggested, new): Mentored engineers');
  });

  it('shows a merged bullet with both of the user’s bullets on was: lines, and accepts a rewrite of it', async () => {
    await readTheResume();
    const merged = await callTool('propose_merge', {
      firstBulletId: 'b1',
      secondBulletId: 'b2',
      text: 'Migrated billing to Postgres and reduced p99 latency from 18% to 3% of requests',
    });
    expect(merged.content).toContain('b1 holds the merged text now, and b2 is gone.');
    const shorter = 'Migrated billing to Postgres, reducing p99 latency from 18% to 3%';
    expect((await callTool('propose_rewrite', { id: 'b1', text: shorter })).isError).toBe(false);
    const { content } = await readTheResume();
    expect(content).toContain(`- b1 (suggested): ${shorter}\n  was: ${B1}\n  was: ${B2}`);
    expect(content).not.toContain('- b2');
    expect(stagedSuggestions()).toHaveLength(1);
  });

  it('reads a kept suggestion as the user’s text and leaves a dropped one out', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    await callTool('propose_rewrite', { id: 'b3', text: 'Wrote the payments runbook' });
    const [kept, dropped] = stagedSuggestions();
    acceptProposals([kept.id]);
    rejectProposals([dropped.id]);
    const { content } = await readTheResume();
    expect(content).toContain('(the draft)');
    expect(content).toContain('- b1: Migrated billing to Postgres');
    expect(content).toContain(`- b3: ${B3}`);
  });

  it('refuses an edit to text another run changed since the read', async () => {
    await readTheResume();
    const otherRun = createAgentToolRun('Tighten my bullets.');
    await runAgentTool(otherRun, 'read_document', {});
    await runAgentTool(otherRun, 'propose_rewrite', waitingRewrite);
    const late = await callTool('propose_rewrite', { id: 'b1', text: 'Led billing' });
    expect(late).toMatchObject({
      isError: true,
      content: expect.stringContaining('changed since you read it'),
    });
  });

  it('refuses an edit to a suggestion the user dropped since the read', async () => {
    await readTheResume();
    await callTool('propose_rewrite', waitingRewrite);
    rejectProposals(stagedSuggestions().map((proposal) => proposal.id));
    const late = await callTool('propose_rewrite', { id: 'b1', text: 'Led billing' });
    expect(late.content).toContain('changed since you read it');
  });
});

describe('what each call was about', () => {
  beforeEach(async () => {
    openDraft(makeResumeWithLines());
    await readTheResume();
  });

  const EXPERIENCE = { kind: 'place', section: 'Experience' };
  const HARBOR = { ...EXPERIENCE, entry: 'Harbor Freight Labs' };

  it.each<[string, Record<string, unknown>, object]>([
    ['propose_rewrite', { id: 'b2', text: 'Cut p99 latency.' }, { ...HARBOR, bullet: 2 }],
    [
      'propose_rewrite',
      { id: 'l3', text: 'Docker' },
      { kind: 'place', section: 'Skills', line: 2 },
    ],
    ['propose_rename', { sectionId: 's1', label: 'Work history' }, EXPERIENCE],
    [
      'propose_replace_everywhere',
      { find: 'Postgres', replace: 'PostgreSQL' },
      { kind: 'term', find: 'Postgres', replace: 'PostgreSQL', count: 2 },
    ],
    [
      'propose_split',
      { bulletId: 'b4', secondStartsWith: 'caching' },
      { ...EXPERIENCE, entry: 'Lantern Maps', bullet: 1 },
    ],
    [
      'propose_merge',
      { firstBulletId: 'b1', secondBulletId: 'b2', text: 'Migrated billing and cut latency.' },
      { ...HARBOR, bullet: 1, lastBullet: 2 },
    ],
    [
      'propose_select',
      { id: 'e2', show: false },
      { ...EXPERIENCE, entry: 'Lantern Maps', show: false },
    ],
    [
      'propose_reorder',
      { order: ['b3', 'b1', 'b2'] },
      { kind: 'list', of: 'bullet', section: 'Experience', entry: 'Harbor Freight Labs' },
    ],
    ['propose_reorder', { order: ['l3', 'l2'] }, { kind: 'list', of: 'line', section: 'Skills' }],
    [
      'propose_reorder',
      { order: ['e2', 'e1'] },
      { kind: 'list', of: 'entry', section: 'Experience' },
    ],
    ['propose_reorder', { order: ['s2', 's1', 's3'] }, { kind: 'list', of: 'section' }],
    [
      'propose_entry',
      { sectionId: 's1', title: 'Intern', organization: 'Acme' },
      { ...EXPERIENCE, entry: 'Acme' },
    ],
    [
      'propose_entry',
      { sectionId: 's1', title: 'Consultant' },
      { ...EXPERIENCE, entry: 'Consultant' },
    ],
    ['propose_add', { into: 'e1', text: 'Mentored two interns' }, HARBOR],
    ['propose_add', { into: 's3', text: 'Kafka, Redis' }, { kind: 'place', section: 'Skills' }],
    ['propose_add', { into: 'l2', text: 'Rust' }, { kind: 'place', section: 'Skills', line: 1 }],
  ])('%s %o', async (name, args, target) => {
    expect((await callTool(name, args)).target).toEqual(target);
  });

  it('names what a refused call tried, and nothing for a handle the run can’t find', async () => {
    const refused = await callTool('propose_merge', {
      firstBulletId: 'b1',
      secondBulletId: 'b3',
      text: 'Joined.',
    });
    expect(refused.isError).toBe(true);
    expect(refused.target).toEqual({ ...HARBOR, bullet: 1, lastBullet: 3 });

    const unknown = await callTool('propose_rewrite', { id: 'b99', text: 'Anything.' });
    expect(unknown.isError).toBe(true);
    expect(unknown.target).toBeUndefined();
  });

  it('keeps it out of what the model reads', async () => {
    const { content } = await callTool('propose_rewrite', { id: 'b2', text: 'Cut p99 latency.' });
    expect(content).not.toContain('Harbor Freight Labs');
  });

  it('names the sections read, in the order the read gives them', async () => {
    const doc = makeResumeWithLines();
    doc.sections.reverse();
    openDraft(doc);
    expect((await readTheResume()).target).toEqual({
      kind: 'resume',
      sections: ['Experience', 'Summary', 'Skills'],
    });
  });
});

describe('read_newest_version', () => {
  const makeVersion = (doc: ResumeData): Version => ({
    id: 'v1',
    templateId: 't1',
    number: 4,
    revision: 1,
    parentId: null,
    kind: 'named',
    source: 'name',
    summary: 'Sent to Harbor',
    section: null,
    rev: 2,
    createdAt: new Date(2026, 9, 20, 14, 3).getTime(),
    doc,
  });

  it('names the version and says what the draft changed since', async () => {
    const version = makeVersion(withBulletText('b1', 'Helped migrate billing'));
    storedVersions.list = [version];
    storedVersions.doc = version.doc;
    const { content, isError, target } = await callTool('read_newest_version');
    expect(isError).toBe(false);
    expect(target).toEqual({ kind: 'version', version: 'v4.1' });
    expect(content).toContain('Newest version: v4.1 "Sent to Harbor", saved 2026-10-20 14:03.');
    expect(content).toMatch(/Since then: .*\(in Experience\)\./);
    expect(content).toContain('- b1: Helped migrate billing');
  });

  it('says when the draft is the same', async () => {
    const version = makeVersion(makeResume());
    storedVersions.list = [version];
    storedVersions.doc = version.doc;
    expect((await callTool('read_newest_version')).content).toContain('The draft is the same');
  });
});

describe('any call', () => {
  it('answers an unknown tool or a missing argument as an error', async () => {
    expect((await callTool('delete_everything')).content).toBe(
      'There is no tool named delete_everything.'
    );
    await readTheResume();
    expect((await callTool('propose_rewrite', { id: 'b1' })).content).toBe(
      'text is needed. text: The whole new bullet or line.'
    );
  });
});

describe('reading the arguments the one way they can be read', () => {
  beforeEach(() => openDraft(makeResumeWithLines()));

  const lastChange = () => stagedChanges().at(-1);

  it('takes a handle in another case, inside other text, or at the end of its path', async () => {
    await readTheResume();
    for (const [id, show] of [
      ['B2', false],
      ['handle b3.', false],
      ['e1b1', false],
    ] as const) {
      const result = await callTool('propose_select', { id, show });
      expect(result.content).toMatch(/^Took ".*" as "b\d"\.\n/);
    }
    expect(stagedChanges()).toMatchObject([
      { place: { bulletId: 'b2' } },
      { place: { bulletId: 'b3' } },
      { place: { bulletId: 'b1' } },
    ]);
  });

  it("takes an item's own words where its handle goes, when one item has them", async () => {
    await readTheResume();
    const result = await callTool('propose_rewrite', {
      id: 'Go, Python, Postgres',
      text: 'Go, Python, PostgreSQL',
    });
    expect(result.content).toMatch(/^Took "Go, Python, Postgres" as "l2"\.\nl2: suggested\./);
    expect(lastChange()).toMatchObject({ place: { lineId: 'l2' } });
  });

  it("refuses a path whose handles don't hold each other, or two handles in one", async () => {
    await readTheResume();
    for (const id of ['e2b1', 'b1 or b2']) {
      const result = await callTool('propose_select', { id, show: false });
      expect(result).toMatchObject({
        isError: true,
        content: expect.stringContaining("doesn't fit id"),
      });
    }
    expect(stagedSuggestions()).toEqual([]);
  });

  it('reads each handle of a list', async () => {
    await readTheResume();
    const result = await callTool('propose_reorder', { order: ['L3', 'l2'] });
    expect(result.content).toMatch(/^Took order as \["l3","l2"\]\.\n/);
    expect(lastChange()).toMatchObject({ after: ['l3', 'l2'] });
  });
});
