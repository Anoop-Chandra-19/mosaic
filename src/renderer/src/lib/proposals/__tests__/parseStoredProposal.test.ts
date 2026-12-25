import { describe, expect, it } from 'vitest';
import type { ProposalChange, ProposalChangeKind } from '@/types/agentProposal';
import { parseStoredProposal } from '../parseStoredProposal';
import { addText, makeProposal, rewrite } from './proposalFixtures';

const FRAME = { title: 'Engineer', organization: 'Lantern Maps' };

/** One change of every kind, so a new kind can't be added without a check for it. */
const CHANGES: Record<ProposalChangeKind, ProposalChange> = {
  rewrite: rewrite('b1', 'Assisted', 'Led'),
  split: {
    kind: 'split',
    sectionId: 's1',
    entryId: 'e1',
    bulletId: 'b1',
    before: 'One. Two.',
    at: 4,
  },
  merge: {
    kind: 'merge',
    sectionId: 's1',
    entryId: 'e1',
    firstId: 'b1',
    secondId: 'b2',
    before: ['One', 'Two'],
    after: 'One and two',
  },
  reorder: {
    kind: 'reorder',
    place: { unit: 'sections' },
    before: ['s1', 's2'],
    after: ['s2', 's1'],
  },
  select: {
    kind: 'select',
    place: { unit: 'entry', sectionId: 's1', entryId: 'e1' },
    before: 'Engineer',
    selected: false,
  },
  add: addText('line', null, 'Rust'),
  entry: { kind: 'entry', sectionId: 's1', frame: FRAME, bullets: ['Drew maps'] },
  section: {
    kind: 'section',
    afterSectionId: 's1',
    section: { kind: 'projects', layout: 'entries', label: 'Projects' },
    contents: { layout: 'entries', entries: [{ frame: FRAME, bullets: ['Drew maps'] }] },
  },
  rename: { kind: 'rename', sectionId: 's1', before: 'Work', after: 'Experience' },
};

describe('parseStoredProposal', () => {
  it.each(Object.values(CHANGES))('reads back a $kind', (change) => {
    const proposal = makeProposal(change, 'p1');
    expect(parseStoredProposal(JSON.stringify(proposal))).toEqual(
      JSON.parse(JSON.stringify(proposal))
    );
  });

  it('reads back a new section with nothing in it yet', () => {
    const empty = makeProposal({ ...CHANGES.section, contents: null } as ProposalChange, 'p1');
    expect(parseStoredProposal(JSON.stringify(empty))).not.toBeNull();
  });

  const proposal = makeProposal(CHANGES.rewrite, 'p1');
  const [version] = proposal.versions;
  it.each([
    ['text that isn’t JSON', 'not json'],
    ['a list', '[]'],
    ['no versions', { ...proposal, versions: [] }],
    ['an unknown status', { ...proposal, status: 'archived' }],
    ['a kept version that isn’t there', { ...proposal, keptVersionId: 'gone' }],
    [
      'an unknown kind of change',
      { ...proposal, versions: [{ ...version, change: { kind: 'recolor' } }] },
    ],
    [
      'a change with a field missing',
      { ...proposal, versions: [{ ...version, change: { ...version.change, after: undefined } }] },
    ],
    [
      'added text without its new id',
      { ...proposal, versions: [{ ...version, change: CHANGES.add, newContentIds: null }] },
    ],
  ])('refuses %s', (_, stored) => {
    expect(
      parseStoredProposal(typeof stored === 'string' ? stored : JSON.stringify(stored))
    ).toBeNull();
  });
});
