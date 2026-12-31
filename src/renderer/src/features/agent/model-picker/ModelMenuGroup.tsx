import { Fragment, useState, type ComponentProps, type ReactNode } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react';
import { AppButton, AppCommandGroup, Text, textVariantClasses } from '@/components/ui-kit';
import { cn } from '@/lib/utils';
import { serverHost } from '@shared/model-providers/serverAddress';
import { buildRowValue, type MenuGroup } from './listMenuModels';
import { LATE_ROW_CLASSES, MenuModelRow } from './MenuModelRow';
import {
  describeFailure,
  describeProviderStatus,
  describeKeyFix,
  describeLoading,
  type FailureWords,
} from './menuWords';
import { formatProviderName } from './modelLabel';

function GroupHeading({ provider }: Pick<MenuGroup, 'provider'>) {
  const status = describeProviderStatus(provider);
  return (
    <>
      <span className="shrink-0">{formatProviderName(provider.id)}</span>
      {provider.id === 'openaiCompatible' && provider.address && (
        <code className="min-w-0 truncate font-mono text-meta font-regular text-ink-muted">
          {serverHost(provider.address)}
        </code>
      )}
      {status && (
        <span className="ml-auto flex shrink-0 items-center gap-1.25 font-regular text-ink-muted">
          {status.isWarning && (
            <span aria-hidden className="size-1.5 rounded-full border-[1.5px] border-warn" />
          )}
          {status.text}
        </span>
      )}
    </>
  );
}

/**
 * A button inside the menu. The command list handles Enter by choosing the highlighted model,
 * so this button stops the Enter key event from reaching it.
 */
export function ListButton({ onKeyDown, ...props }: ComponentProps<typeof AppButton>) {
  return (
    <AppButton
      variant="listAction"
      size="xs"
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.stopPropagation();
        onKeyDown?.(event);
      }}
      {...props}
    />
  );
}

const GROUP_BUTTON_CLASSES = 'gap-1 pr-2 pl-6.75';

/** A line of text in a provider's group, such as an error or a loading message. */
function GroupLine({ children }: { children: ReactNode }) {
  return (
    <Text
      as="p"
      variant="secondary"
      className="flex min-h-6.5 items-baseline gap-2 py-1 pr-2 pl-6.75 text-ink-muted"
    >
      {children}
    </Text>
  );
}

function LoadingLine({ words }: { words: string }) {
  return (
    <GroupLine>
      <span
        aria-hidden
        className="-ml-4.75 size-2.75 shrink-0 animate-spin self-center rounded-full border-[1.5px] border-line-heavy border-t-ink-soft [animation-duration:900ms] motion-reduce:[animation-duration:2400ms]"
      />
      <span>{words}</span>
    </GroupLine>
  );
}

function FailureLine({ words, onRetry }: { words: FailureWords; onRetry: () => void }) {
  return (
    <GroupLine>
      <span className="min-w-0 flex-1 text-pretty">
        {words.before}
        {words.address && (
          <code className={cn(textVariantClasses('meta'), 'text-ink-soft')}>{words.address}</code>
        )}
        {words.after}
      </span>
      <ListButton
        variant="link"
        onClick={onRetry}
        className="h-auto w-auto shrink-0 rounded-sm px-0.75 text-foreground"
      >
        Try again
      </ListButton>
    </GroupLine>
  );
}

interface ModelMenuGroupProps {
  group: MenuGroup;
  query: string;
  /** True after the user pressed Try again for this provider. */
  hasRetried: boolean;
  onPick: (model: string) => void;
  onOpenList: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
}

/** The end of a provider's group: a button, a loading message, an error, or nothing. */
function GroupEnd({
  group,
  query,
  hasRetried,
  isLate,
  onOpenList,
  onRetry,
  onOpenSettings,
}: Omit<ModelMenuGroupProps, 'onPick'> & { isLate: boolean }) {
  const { provider, known, rest, countWhenOpened } = group;
  const { list } = provider;
  const hasModelsAbove = known.length > 0;
  if (list.status === 'loading') {
    return <LoadingLine words={describeLoading(hasModelsAbove)} />;
  }
  if (list.status === 'failed') {
    const words = describeFailure(provider, list.failure, { hasRetried, hasModelsAbove });
    return <FailureLine words={words} onRetry={onRetry} />;
  }
  if (query !== '') return null;
  const keyFix = describeKeyFix(provider);
  if (keyFix) {
    return (
      <ListButton onClick={onOpenSettings} className={GROUP_BUTTON_CLASSES}>
        {keyFix}
      </ListButton>
    );
  }
  if (countWhenOpened !== null) {
    return (
      <ListButton
        onClick={onOpenList}
        className={cn(GROUP_BUTTON_CLASSES, isLate && LATE_ROW_CLASSES)}
      >
        All {countWhenOpened} models
        <CaretDownIcon className="size-2.5" />
      </ListButton>
    );
  }
  if (!hasModelsAbove && rest.length === 0) return <GroupLine>No chat models found.</GroupLine>;
  return null;
}

/** One provider in the model menu, with its heading and models. */
export function ModelMenuGroup(props: ModelMenuGroupProps) {
  const { group, query, onPick, onOpenList } = props;
  const { provider, known, rest } = group;
  // Models added while the menu is open are animated. Search results are not.
  const [isLate, setIsLate] = useState(false);
  const shouldBeLate = query === '' && (isLate || provider.list.status === 'loading');
  if (isLate !== shouldBeLate) setIsLate(shouldBeLate);

  const buildRowProps = (name: string) => ({
    value: buildRowValue(provider.id, name),
    query,
    onPick: () => onPick(name),
  });
  // The number of rows above each section. Animation delays are counted across all sections.
  const rowsBefore = rest.map((_, index) =>
    rest.slice(0, index).reduce((count, section) => count + section.models.length, 0)
  );

  return (
    <AppCommandGroup
      heading={<GroupHeading provider={provider} />}
      className="overflow-visible not-first:mt-1.25 not-first:border-t not-first:border-line **:[[cmdk-group-heading]]:sticky **:[[cmdk-group-heading]]:top-0 **:[[cmdk-group-heading]]:z-1 **:[[cmdk-group-heading]]:items-baseline **:[[cmdk-group-heading]]:gap-1.75 **:[[cmdk-group-heading]]:bg-pane-raised **:[[cmdk-group-heading]]:pt-1.75 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-support **:[[cmdk-group-heading]]:font-strong **:[[cmdk-group-heading]]:text-ink-soft **:[[cmdk-group-heading]]:normal-case"
    >
      {known.map((model) => (
        <MenuModelRow key={model.name} model={model} {...buildRowProps(model.name)} />
      ))}
      {rest.map((section, sectionIndex) => (
        <Fragment key={section.vendor ?? `none-${sectionIndex}`}>
          {section.vendor && (
            <Text as="p" variant="caption" className="px-2 pt-1.75 pb-0.5 pl-6.75 text-ink-muted">
              {section.vendor}
            </Text>
          )}
          {section.models.map((model, index) => (
            <MenuModelRow
              key={model.name}
              model={model}
              isUnderVendor={section.vendor !== null}
              lateIndex={isLate ? rowsBefore[sectionIndex] + index : null}
              {...buildRowProps(model.name)}
            />
          ))}
        </Fragment>
      ))}
      <GroupEnd
        {...props}
        isLate={isLate}
        onOpenList={() => {
          setIsLate(true);
          onOpenList();
        }}
      />
    </AppCommandGroup>
  );
}
