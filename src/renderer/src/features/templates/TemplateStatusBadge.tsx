import { AppTooltip, Badge } from '@/components/ui-kit';
import type { TemplateStatus } from './useTemplateStatus';

// The badge is neutral on purpose. Amber is reserved for the assistant's pending
// suggestions, so the document's own state never draws attention away from them.
//
// The badge is in the top bar. When the bar is narrow (`TitleBar` is the `titlebar`
// container), "edited" shows as a dot and "up to date" is hidden, because it needs no notice.
const BADGES: Partial<
  Record<
    TemplateStatus,
    { label: string; title: string; tone: 'filled' | 'plain'; whenNarrow: 'dot' | 'hidden' }
  >
> = {
  edited: {
    label: 'edited',
    title: 'Saved as you type. Name a version when you want to find this state again.',
    tone: 'filled',
    whenNarrow: 'dot',
  },
  clean: {
    label: 'up to date',
    title: "Your draft matches the newest version in this template's history.",
    tone: 'plain',
    whenNarrow: 'hidden',
  },
};

export function TemplateStatusBadge({ status }: { status: TemplateStatus }) {
  const badge = BADGES[status];
  if (!badge) return null;
  return (
    <AppTooltip content={badge.title}>
      <span className="inline-flex shrink-0 items-center">
        <Badge tone={badge.tone} className="@max-[50rem]/titlebar:hidden">
          {badge.label}
        </Badge>
        {badge.whenNarrow === 'dot' && (
          <span
            role="img"
            aria-label={badge.label}
            className="hidden size-1.75 rounded-full bg-ink-muted @max-[50rem]/titlebar:block"
          />
        )}
      </span>
    </AppTooltip>
  );
}
