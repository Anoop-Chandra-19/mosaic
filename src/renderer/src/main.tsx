import { StrictMode, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { IconContext, type IconProps } from '@phosphor-icons/react';
import './index.css';
import App from './App.tsx';
import { BootFailure } from '@/features/shell/BootFailure';
import {
  recheckOpenProposals,
  watchProposalAnchors,
} from '@/features/suggestions/proposals/recheckProposals';
import { appService } from '@/lib/services/appService';
import { getDb } from '@/lib/services/mosaicDb';
import { hydrateStores } from '@/stores/hydrateStores';
import { flushDraft, saveSuggestionsAsTheyChange } from '@/stores/resumeStore';
import { loadTemplateSuggestions } from '@/stores/suggestionLoading';
import { useTemplateStore } from '@/stores/templateStore';

const root = createRoot(document.getElementById('root')!);

/*
 * Every icon's defaults. A provider replaces Phosphor's own defaults rather than adding to
 * them, so its colour, size and mirroring are repeated here. Bold, since regular reads thin
 * beside the interface type at 12 to 16px. Icons are decoration, hidden from screen readers;
 * one that names something sets `aria-hidden={false}`.
 */
const ICON_DEFAULTS: IconProps = {
  color: 'currentColor',
  size: '1em',
  weight: 'bold',
  mirrored: false,
  'aria-hidden': true,
};

// Nothing renders until the stores hold what is on disk, so the first paint is the real one.
getDb()
  .boot()
  .then(async (boot) => {
    if (boot.draft) await loadTemplateSuggestions(boot.draft.templateId);
    hydrateStores(boot);
    saveSuggestionsAsTheyChange();
    watchProposalAnchors();
    recheckOpenProposals();
    // On the way out, the draft is saved and then kept as a version: undo does not survive
    // quitting, so this is the only record left of an editing session nobody named.
    appService.onFlushRequest(async () => {
      await useTemplateStore.getState().snapshotOpenDraft('closed');
      return flushDraft();
    });
    // Built a slice at a time, so a long resume doesn't hold the window up while it mounts.
    startTransition(() =>
      root.render(
        <StrictMode>
          <IconContext.Provider value={ICON_DEFAULTS}>
            <App />
          </IconContext.Provider>
        </StrictMode>
      )
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    root.render(<BootFailure message={(error as Error).message} />);
  });
