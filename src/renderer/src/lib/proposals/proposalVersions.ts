import type { Proposal, ProposalVersion } from '@/types/agentProposal';

/*
 * Proposals are the assistant's suggested changes to a draft. This folder holds the rules
 * for them: what the resume looks like with suggestions in it, which changes are allowed,
 * and how a later change updates an earlier suggestion. Nothing here reads or writes a
 * store. `features/suggestions/proposals/` stages, keeps and applies suggestions with these
 * functions.
 *
 * A template's suggestions are one list, in the order they were made. `workingCopy.ts`
 * applies the waiting and kept ones to the draft in that order, using
 * `applyProposalsToResume.ts`. The assistant reads and edits that copy, so it can change
 * text that an earlier suggestion wrote.
 *
 * `validateProposal.ts` refuses a change that doesn't fit the working copy,
 * `newContentIds.ts` creates ids for what a change adds, and `checks/checkProposal.ts`
 * flags what the user should look at. When a change rewrites text that an earlier
 * suggestion wrote, `rewordSuggestion.ts` changes that suggestion's text. When a change
 * adds an entry or a line to a section that an earlier suggestion made, or a bullet to an
 * entry that one made, `fillSuggestion.ts` puts it into that suggestion. When a change
 * reorders a list that an earlier suggestion reordered, `reorderAgain.ts` changes the order
 * in that suggestion.
 *
 * This file reads and changes a suggestion's list of versions. Every suggestion has at
 * least one. Its active version is the one the page, Preview and Apply use: the version the
 * user kept, or the newest when they haven't kept one. A card can show another version than
 * the active one, so the user can read it before they keep it. `nextVersion.ts` decides
 * which version a later change goes into.
 *
 * The user's edits are stored in each version's `review`, apart from the assistant's
 * `change`, and `reviewedChange.ts` combines the two.
 *
 * The suggestions feature uses every file here, but only `checkProposal.ts` and
 * `unfilledGap.ts` in `checks/`. Other features use this file, `workingCopy.ts`,
 * `reviewedChange.ts`, `validateProposal.ts`, `checks/checkProposal.ts`,
 * `applyProposalsToResume.ts`, and `listEmptySectionIds` in `fillSuggestion.ts`.
 */

export const readNewestVersion = ({ versions }: Proposal): ProposalVersion =>
  versions[versions.length - 1];

/** Return the suggestion's kept version, or null when the user hasn't kept one. */
export const readKeptVersion = (proposal: Proposal): ProposalVersion | null =>
  proposal.versions.find((version) => version.id === proposal.keptVersionId) ?? null;

/** Return the suggestion's active version: the one the user kept, or else the newest. */
export const readActiveVersion = (proposal: Proposal): ProposalVersion =>
  readKeptVersion(proposal) ?? readNewestVersion(proposal);

/**
 * Return the version with this id. Without an id, or when no version has it, return the
 * active version.
 */
export const findVersion = (proposal: Proposal, versionId?: string | null): ProposalVersion =>
  proposal.versions.find((version) => version.id === versionId) ?? readActiveVersion(proposal);

/** Return the version's number on its card, counting from 1 for the oldest. */
export const readVersionNumber = (proposal: Proposal, versionId: string): number =>
  proposal.versions.findIndex((version) => version.id === versionId) + 1;

/**
 * Return the version a card shows: the one the user chose to show, or else the newest. A
 * chosen version that no longer exists falls back to the newest too.
 */
export const readShownVersion = (proposal: Proposal, shownId?: string | null): ProposalVersion =>
  proposal.versions.find((version) => version.id === shownId) ?? readNewestVersion(proposal);

/** Return a copy of the suggestion with `version` in place of the version that has its id. */
export const replaceVersion = (proposal: Proposal, version: ProposalVersion): Proposal => ({
  ...proposal,
  versions: proposal.versions.map((each) => (each.id === version.id ? version : each)),
});

/** Return a copy of the suggestion with `version` added as its newest version. */
export const addVersion = (proposal: Proposal, version: ProposalVersion): Proposal => ({
  ...proposal,
  versions: [...proposal.versions, version],
});

/**
 * Return a copy of the suggestion with one version kept. Without `versionId`, it keeps the
 * active version.
 */
export const keepVersion = (
  proposal: Proposal,
  versionId = readActiveVersion(proposal).id
): Proposal => ({ ...proposal, status: 'accepted', keptVersionId: versionId });

/** Return a copy of the suggestion with nothing kept, so it waits for the user again. */
export const returnToWaiting = (proposal: Proposal): Proposal => ({
  ...proposal,
  status: 'pending',
  keptVersionId: null,
});

/**
 * Return a copy of the suggestion with the user's keep or drop undone. Undoing a drop
 * brings back the version the user kept before they dropped it, still kept. Anything else
 * goes back to waiting, with nothing kept.
 */
export const undoDecision = (proposal: Proposal): Proposal =>
  proposal.status === 'rejected' && readKeptVersion(proposal)
    ? { ...proposal, status: 'accepted' }
    : returnToWaiting(proposal);
