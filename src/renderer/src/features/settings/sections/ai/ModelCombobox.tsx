import { useRef, useState, type ReactNode } from 'react';
import { CheckIcon, CaretDownIcon } from '@phosphor-icons/react';
import {
  AppButton,
  AppCommand,
  AppCommandField,
  AppCommandGroup,
  AppCommandItem,
  AppCommandList,
  AppPopover,
  AppPopoverAnchor,
  AppPopoverContent,
  Text,
  textVariantClasses,
} from '@/components/ui-kit';
import { findQueryInName } from '@/lib/model-choice/matchModelNames';
import { modelsService } from '@/lib/services/modelsService';
import { cn } from '@/lib/utils';
import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { groupModelChoices } from './groupModelChoices';

/** The footer under the list: a line about the last request, and a button to request again. */
export function ModelListResult({
  words,
  actionLabel,
  onAction,
}: {
  words: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <>
      <span>{words}</span>
      <AppButton
        variant="link"
        size="xs"
        onClick={onAction}
        className="h-auto shrink-0 p-0 text-ink-muted hover:text-foreground hover:no-underline"
      >
        {actionLabel}
      </AppButton>
    </>
  );
}

/** Shows a model's name with the part that matches the search text highlighted. */
function MatchedName({ model, query }: { model: string; query: string }) {
  const found = findQueryInName(model, query);
  if (!found) return model;
  return (
    <>
      {found.before}
      <b className="font-strong text-foreground underline decoration-line-heavy underline-offset-2">
        {found.match}
      </b>
      {found.after}
    </>
  );
}

function ModelRow({
  value,
  isCurrent,
  tag,
  children,
  onPick,
}: {
  /** cmdk's name for the row: the model, or what the row does. */
  value: string;
  isCurrent: boolean;
  tag?: string;
  children: ReactNode;
  onPick: () => void;
}) {
  return (
    <AppCommandItem
      value={value}
      onSelect={onPick}
      className="min-h-7 gap-2 py-0 font-mono text-meta"
    >
      <span className="grid w-3 shrink-0 place-items-center text-foreground">
        {isCurrent && <CheckIcon aria-hidden className="size-2.75" weight="bold" />}
      </span>
      <span className="min-w-0 truncate">{children}</span>
      {tag && (
        <Text variant="secondary" className="ml-auto shrink-0 font-sans text-ink-faint">
          {tag}
        </Text>
      )}
    </AppCommandItem>
  );
}

interface ModelComboboxProps {
  provider: ModelProviderId;
  model: string;
  /** Mosaic's pick for the provider, if it has one. */
  suggested: string | null;
  /** The provider's models. Empty if the list hasn't loaded. */
  listed: string[];
  /** Shown under the list. It says when the list was loaded or why it couldn't be. */
  footer: ReactNode;
  onChange: (model: string) => void;
}

/**
 * The field for choosing a model. Typing in it searches the list below, which shows Mosaic's
 * pick and the models used before, then the provider's list. A name that is not in the list
 * can still be used.
 */
export function ModelCombobox({
  provider,
  model,
  suggested,
  listed,
  footer,
  onChange,
}: ModelComboboxProps) {
  const label = MODEL_PROVIDER_OPTION_BY_ID[provider].label;
  // The text typed while the list is open. When it is null, the field shows the saved model.
  const [query, setQuery] = useState<string | null>(null);
  const [used, setUsed] = useState<string[]>([]);
  const fieldRef = useRef<HTMLDivElement>(null);
  const isOpen = query !== null;

  const open = () => {
    if (isOpen) return;
    setQuery('');
    // This is read each time the list opens, because a run may have used another model since.
    void modelsService.usedBefore(provider).then(setUsed);
  };
  const close = () => setQuery(null);
  const pick = (picked: string) => {
    onChange(picked);
    close();
  };

  const typed = query?.trim() ?? '';
  const groups = groupModelChoices({
    provider,
    suggested,
    used,
    listed,
    query: typed,
  });
  const isTypedListed = groups.some((group) =>
    group.choices.some((choice) => choice.model === typed)
  );

  return (
    <AppCommand label={`${label} models`} className="h-auto w-auto overflow-visible">
      <AppPopover open={isOpen} onOpenChange={(next) => !next && close()}>
        <AppPopoverAnchor asChild>
          <div ref={fieldRef} className="w-[15.625rem]">
            <AppCommandField
              value={query ?? model}
              onValueChange={(text) => setQuery(text)}
              onFocus={open}
              onClick={open}
              onKeyDown={(event) => {
                if (!isOpen && event.key === 'ArrowDown') {
                  event.preventDefault();
                  open();
                }
              }}
              placeholder={isOpen ? 'Search models' : (suggested ?? undefined)}
              aria-label={`${label} model`}
              spellCheck={false}
              autoComplete="off"
              className="pr-8 font-mono text-meta"
              trailing={
                <AppButton
                  variant="ghost"
                  size="xs"
                  shape="square"
                  tabIndex={-1}
                  aria-label="Models"
                  onClick={isOpen ? close : open}
                >
                  <CaretDownIcon aria-hidden />
                </AppButton>
              }
            />
          </div>
        </AppPopoverAnchor>
        <AppPopoverContent
          align="end"
          sideOffset={4}
          className="flex w-[20.625rem] flex-col p-0"
          shouldHoldScroll
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          // The field and its button sit outside the list but belong to it.
          onInteractOutside={(event) => {
            if (event.target instanceof Node && fieldRef.current?.contains(event.target)) {
              event.preventDefault();
            }
          }}
          // Choosing with the pointer keeps the typing in the field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {query === '' && (
            <Text
              as="p"
              variant="secondary"
              className="border-b border-line px-2.5 py-1.75 text-ink-faint"
            >
              Using <span className={textVariantClasses('meta')}>{model}</span>
            </Text>
          )}
          <AppCommandList className="max-h-58 flex-none p-1.25">
            {groups.map((group) => (
              <AppCommandGroup
                key={group.heading ?? 'pick'}
                // cmdk takes a null heading for a ref and throws, so none is undefined.
                heading={
                  group.heading === null ? undefined : (
                    <>
                      <span>{group.heading}</span>
                      {group.count !== undefined && (
                        <span className="ml-auto font-mono font-regular tracking-normal normal-case">
                          {group.count}
                        </span>
                      )}
                    </>
                  )
                }
              >
                {group.choices.map((choice) => (
                  <ModelRow
                    key={choice.model}
                    value={choice.model}
                    isCurrent={choice.model === model}
                    tag={choice.tag}
                    onPick={() => pick(choice.model)}
                  >
                    <MatchedName model={choice.model} query={typed} />
                  </ModelRow>
                ))}
              </AppCommandGroup>
            ))}
            {typed && !isTypedListed && (
              // Curly quotes keep its value apart from every model's own name.
              <ModelRow
                value={`Use “${typed}”`}
                isCurrent={false}
                tag="not listed"
                onPick={() => pick(typed)}
              >
                Use “{typed}”
              </ModelRow>
            )}
          </AppCommandList>
          <div
            className={cn(
              textVariantClasses('secondary'),
              'flex items-baseline justify-between gap-2.5 border-t border-line px-2.5 py-1.75 text-ink-faint'
            )}
          >
            {footer}
          </div>
        </AppPopoverContent>
      </AppPopover>
    </AppCommand>
  );
}
