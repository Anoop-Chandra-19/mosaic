import { beforeEach, describe, expect, it } from 'vitest';
import { useProposalStore } from '@/stores/proposalStore';
import { getResumeSnapshot, useResumeStore } from '@/stores/resumeStore';
import type { OrderPlace } from '@/types/agentProposal';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import { buildWorkingCopy } from '@/lib/proposals/workingCopy';
import { addText, makeResumeWithLines } from '@/lib/proposals/__tests__/proposalFixtures';
import { readOrder } from '@/lib/resume/proposalAnchor';
import {
  acceptProposals,
  keepProposalVersion,
  rejectProposals,
  stageProposals,
} from '../proposalActions';

const SECTIONS: OrderPlace = { unit: 'sections' };
const BULLETS: OrderPlace = { unit: 'bullets', sectionId: 's1', entryId: 'e1' };

beforeEach(() => {
  useProposalStore.setState({ byTemplate: {} });
  useResumeStore.getState().loadDraft({ templateId: 't1', doc: makeResumeWithLines(), rev: 1 });
});

const proposals = () => useProposalStore.getState().byTemplate.t1 ?? [];
const changes = () => proposals().map((proposal) => readActiveVersion(proposal).change);
const workingCopy = () => buildWorkingCopy(getResumeSnapshot(), proposals());
const workingOrder = (place: OrderPlace) => readOrder(workingCopy(), place)!;

/** Suggest a new order for a list, starting from the order the working copy holds now. */
const reorder = (place: OrderPlace, after: string[], reason?: string) =>
  stageProposals('', [
    {
      source: 'reorder',
      change: { kind: 'reorder', place, before: workingOrder(place), after },
      reason,
    },
  ]);

describe('a new order for a list that a waiting suggestion already reorders', () => {
  it('changes that suggestion, which then holds both moves and both reasons', () => {
    reorder(BULLETS, ['b3', 'b1', 'b2'], 'The runbook goes first.');
    const result = reorder(BULLETS, ['b3', 'b2', 'b1'], 'Billing goes last.');

    expect(result.proposals).toEqual([]);
    expect(result.revised).toMatchObject([{ index: 0, isRemoved: false, isNewVersion: false }]);
    expect(changes()).toMatchObject([{ before: ['b1', 'b2', 'b3'], after: ['b3', 'b2', 'b1'] }]);
    expect(readActiveVersion(proposals()[0]).reason).toBe(
      'The runbook goes first. Billing goes last.'
    );
  });

  it('leaves neither move behind when the user drops it', () => {
    reorder(SECTIONS, ['s3', 's1', 's2']);
    reorder(SECTIONS, ['s3', 's2', 's1']);
    rejectProposals([proposals()[0].id]);

    expect(workingOrder(SECTIONS)).toEqual(['s1', 's2', 's3']);
  });

  it('removes the suggestion when it puts the user’s order back', () => {
    reorder(BULLETS, ['b3', 'b1', 'b2']);
    const result = reorder(BULLETS, ['b1', 'b2', 'b3']);

    expect(result.revised).toMatchObject([{ isRemoved: true }]);
    expect(proposals()).toEqual([]);
  });

  it('starts from the order the user has now, when they moved something since', () => {
    reorder(SECTIONS, ['s3', 's1', 's2']);
    const draft = makeResumeWithLines();
    draft.sections.forEach((section) => (section.order = ['s2', 's1', 's3'].indexOf(section.id)));
    useResumeStore.getState().loadDraft({ templateId: 't1', doc: draft, rev: 2 });

    // This was the order when the suggestion was made, but it isn't the user's order now.
    reorder(SECTIONS, ['s1', 's2', 's3']);

    expect(changes()).toMatchObject([{ before: ['s2', 's1', 's3'], after: ['s1', 's2', 's3'] }]);
  });
});

describe('a new order for a list whose order the user kept', () => {
  it('is a second version, and the kept one still applies', () => {
    const [first] = reorder(BULLETS, ['b3', 'b1', 'b2']).proposals;
    acceptProposals([first.id]);
    const result = reorder(BULLETS, ['b3', 'b2', 'b1'], 'Billing goes last.');

    expect(result.revised).toMatchObject([{ isNewVersion: true }]);
    expect(proposals()).toHaveLength(1);
    expect(proposals()[0].versions).toMatchObject([
      { change: { before: ['b1', 'b2', 'b3'], after: ['b3', 'b1', 'b2'] } },
      { change: { before: ['b1', 'b2', 'b3'], after: ['b3', 'b2', 'b1'] } },
    ]);
    expect(workingOrder(BULLETS)).toEqual(['b3', 'b1', 'b2']);
  });

  it('adds its move to a second version that still waits', () => {
    const [first] = reorder(SECTIONS, ['s3', 's1', 's2']).proposals;
    acceptProposals([first.id]);
    reorder(SECTIONS, ['s3', 's2', 's1']);
    // The working copy still shows the kept order, so this only moves s3 to right after s2.
    reorder(SECTIONS, ['s1', 's2', 's3']);

    const { versions } = proposals()[0];
    expect(versions).toHaveLength(2);
    keepProposalVersion(first.id, versions[1].id);
    expect(workingOrder(SECTIONS)).toEqual(['s2', 's3', 's1']);
  });

  it('is a suggestion of its own when it puts the user’s order back', () => {
    const [first] = reorder(BULLETS, ['b3', 'b1', 'b2']).proposals;
    acceptProposals([first.id]);
    const result = reorder(BULLETS, ['b1', 'b2', 'b3']);

    expect(result.revised).toEqual([]);
    expect(changes()).toMatchObject([{ after: ['b3', 'b1', 'b2'] }, { after: ['b1', 'b2', 'b3'] }]);
  });
});

describe('a new order that no earlier suggestion can hold', () => {
  it('is a suggestion of its own for another list', () => {
    reorder(BULLETS, ['b3', 'b1', 'b2']);
    reorder(SECTIONS, ['s3', 's1', 's2']);

    expect(changes()).toMatchObject([{ place: BULLETS }, { place: SECTIONS }]);
  });

  it('is a suggestion of its own once the list has a new bullet', () => {
    reorder(BULLETS, ['b3', 'b1', 'b2']);
    stageProposals('', [
      { source: 'add', change: addText('bullet', 'b2', 'Mentored two interns') },
    ]);
    reorder(BULLETS, workingOrder(BULLETS).toReversed());

    expect(changes().map((change) => change.kind)).toEqual(['reorder', 'add', 'reorder']);
  });

  it('is a suggestion of its own after the user dropped the earlier order', () => {
    const [first] = reorder(BULLETS, ['b3', 'b1', 'b2']).proposals;
    rejectProposals([first.id]);
    reorder(BULLETS, ['b2', 'b1', 'b3']);

    expect(proposals().map((proposal) => proposal.status)).toEqual(['rejected', 'pending']);
  });
});
