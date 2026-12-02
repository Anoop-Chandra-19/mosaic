import type { WorkspaceSurface } from '@/stores/overlayStore';
import { useIsSurfaceAround } from './surfaceAround';
import { replacesTheWorkspace } from './useShownSurface';

// A view that replaces the workspace takes the side panels away. This hook tells the
// sidebar and the assistant pane how to leave, without either importing the other or the views.

/**
 * How the side panels leave for a view, and come back when it closes. `slide`: each panel
 * slides off to its own edge, for any view that replaces the workspace. `handover`: a view
 * with panels of its own in their place, like review's inspector taking the assistant's
 * column with a vertical push.
 */
export type SideExit = 'handover' | 'slide';

/** The views whose own panels take the side panels' place, instead of a slide. */
const HANDS_OVER_THE_SIDES: ReadonlySet<WorkspaceSurface['kind']> = new Set(['review']);

/**
 * How the side panels move for the view that is requested, open, or still closing; null
 * when no view replaces the workspace. While it is not null, the panels animate apart from
 * the workspace instead of receding with it.
 */
export function useSideExit(): SideExit | null {
  const isReplacedAround = useIsSurfaceAround(replacesTheWorkspace);
  const isHandoverAround = useIsSurfaceAround((surface) => HANDS_OVER_THE_SIDES.has(surface.kind));
  if (!isReplacedAround) return null;
  return isHandoverAround ? 'handover' : 'slide';
}
