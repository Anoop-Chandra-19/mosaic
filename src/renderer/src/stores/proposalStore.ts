import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { storage } from '@/lib/services/storageService';
import type { Proposal, ProposalStatus } from '@/types/agentProposal';

/*
 * The assistant's suggestions for each template. They are kept apart from the draft until the
 * user applies them. The app reads and changes them here, in memory: `suggestionLoading`
 * fills this store from the database, and `resumeStore` saves every change to it.
 *
 * Only the files in `features/suggestions/proposals/` change a suggestion.
 */

interface ProposalState {
  /** By template id. A template is missing until its suggestions are read from the database. */
  byTemplate: Record<string, Proposal[]>;
  /**
   * Add the suggestions read from the database, and which of them each saved version
   * contains. If a suggestion is already in the store, the store's copy is kept, because it
   * can have changes that aren't saved yet.
   */
  addLoaded: (
    templateId: string,
    stored: Proposal[],
    idsByVersion: Record<string, string[]>
  ) => void;
  addProposals: (templateId: string, proposals: Proposal[]) => void;
  /** Replace a template's whole list, in the order the suggestions were made. */
  setProposals: (templateId: string, proposals: Proposal[]) => void;
  /** Puts back proposals by id, as their writer rebuilt them. */
  replaceProposals: (templateId: string, proposals: Proposal[]) => void;
  setStatus: (templateId: string, ids: readonly string[], status: ProposalStatus) => void;
  /** All of a template's, or only these. */
  removeProposals: (templateId: string, ids?: readonly string[]) => void;
  /**
   * By version id, the ids of the suggestions in each version that applying saved. The oldest
   * version is first.
   */
  idsByAppliedVersion: Record<string, string[]>;
  /** Also writes it to the database. */
  recordAppliedVersion: (versionId: string, proposalIds: string[]) => void;
}

export const useProposalStore = create<ProposalState>()(
  immer((set) => ({
    byTemplate: {},

    addLoaded: (templateId, stored, idsByVersion) =>
      set((state) => {
        const current = state.byTemplate[templateId] ?? [];
        const storedIds = new Set(stored.map((proposal) => proposal.id));
        state.byTemplate[templateId] = [
          ...stored.map((each) => current.find((proposal) => proposal.id === each.id) ?? each),
          ...current.filter((proposal) => !storedIds.has(proposal.id)),
        ];
        state.idsByAppliedVersion = { ...idsByVersion, ...state.idsByAppliedVersion };
      }),

    addProposals: (templateId, proposals) =>
      set((state) => {
        (state.byTemplate[templateId] ??= []).push(...proposals);
      }),

    setProposals: (templateId, proposals) =>
      set((state) => {
        state.byTemplate[templateId] = proposals;
      }),

    replaceProposals: (templateId, proposals) =>
      set((state) => {
        const list = state.byTemplate[templateId] ?? [];
        for (const proposal of proposals) {
          const index = list.findIndex((p) => p.id === proposal.id);
          if (index >= 0) list[index] = proposal;
        }
      }),

    setStatus: (templateId, ids, status) =>
      set((state) => {
        for (const proposal of state.byTemplate[templateId] ?? []) {
          if (ids.includes(proposal.id)) proposal.status = status;
        }
      }),

    removeProposals: (templateId, ids) =>
      set((state) => {
        if (!ids) delete state.byTemplate[templateId];
        else {
          state.byTemplate[templateId] = (state.byTemplate[templateId] ?? []).filter(
            (proposal) => !ids.includes(proposal.id)
          );
        }
      }),

    idsByAppliedVersion: {},

    recordAppliedVersion: (versionId, proposalIds) => {
      set((state) => {
        state.idsByAppliedVersion[versionId] = proposalIds;
      });
      storage.suggestions
        .recordVersion(versionId, proposalIds)
        .catch((error: unknown) =>
          console.error('Could not store which suggestions a version holds', error)
        );
    },
  }))
);

const NO_PROPOSALS: Proposal[] = [];

export function selectTemplateProposals(state: ProposalState, templateId: string | null) {
  return (templateId && state.byTemplate[templateId]) || NO_PROPOSALS;
}

/** Suggestions still waiting on the user: neither applied nor turned down. */
export function selectWaitingCount(state: ProposalState, templateId: string | null): number {
  return selectTemplateProposals(state, templateId).filter(
    (proposal) => proposal.status === 'pending' || proposal.status === 'accepted'
  ).length;
}
