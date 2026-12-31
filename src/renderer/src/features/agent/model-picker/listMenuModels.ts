import { isModelListed, matchesQuery } from '@/lib/model-choice/matchModelNames';
import type { ModelProviderId } from '@shared/types/modelProviders';
import type { MenuProvider } from './menuProvider';

export interface MenuModel {
  name: string;
  /** True for the model the next message will use. */
  isCurrent: boolean;
  /** False only if the provider says the model can't use tools. */
  canUseTools: boolean;
  /** False if the model can't run, so the menu doesn't let the user pick it. */
  canPick: boolean;
}

/** Models listed together. OpenRouter's have a vendor heading. Without one, `vendor` is null. */
export interface MenuModelSection {
  vendor: string | null;
  models: MenuModel[];
}

/** One provider and the models to show under it. */
export interface MenuGroup {
  provider: MenuProvider;
  isCurrent: boolean;
  /** The models used before and the current one. The menu always shows these. */
  known: MenuModel[];
  /** The rest of the provider's list. Empty while the list is closed. */
  rest: MenuModelSection[];
  /** The number of models in the whole list, if part of it is not shown. Otherwise null. */
  countWhenOpened: number | null;
}

interface MenuChoices {
  /** The providers that are set up, and the one in use even if it isn't. */
  providers: MenuProvider[];
  current: { provider: ModelProviderId; model: string | null };
  query: string;
  /** The providers whose whole list the user has opened. */
  opened: ModelProviderId[];
}

const listKnownNames = (provider: MenuProvider, currentModel: string | null): string[] => {
  const { list, used } = provider;
  // Ollama lists every model it has, so a used model that is missing was deleted.
  const isDeleted = (model: string) =>
    provider.id === 'ollama' &&
    list.status === 'ready' &&
    !isModelListed([...list.models, ...list.withoutTools], model);
  const names = used.filter((model) => !isDeleted(model));
  if (currentModel !== null && !names.includes(currentModel)) names.push(currentModel);
  return names;
};

/** OpenRouter's names start with their vendor: "anthropic/claude-sonnet-5". */
function groupByVendor(models: MenuModel[]): MenuModelSection[] {
  const byVendor = new Map<string, MenuModel[]>();
  for (const model of models) {
    const vendor = model.name.split('/')[0];
    byVendor.set(vendor, [...(byVendor.get(vendor) ?? []), model]);
  }
  return [...byVendor].map(([vendor, vendorModels]) => ({ vendor, models: vendorModels }));
}

function buildGroup(provider: MenuProvider, choices: MenuChoices): MenuGroup {
  const { current, query, opened } = choices;
  const isCurrent = provider.id === current.provider;
  const currentModel = isCurrent ? current.model : null;
  const { list } = provider;
  const listed = list.status === 'ready' ? [...list.models, ...list.withoutTools] : [];
  const withoutTools = list.status === 'ready' ? list.withoutTools : [];

  const toModel = (name: string): MenuModel => {
    const canUseTools = !isModelListed(withoutTools, name);
    return {
      name,
      isCurrent: name === currentModel,
      canUseTools,
      canPick: canUseTools && list.status !== 'keyRefused',
    };
  };

  const knownNames = listKnownNames(provider, currentModel);
  const known = knownNames.map(toModel);
  // `listed` already has the models that can't use tools last.
  const rest = listed
    .filter((name) => !knownNames.some((knownName) => isModelListed([name], knownName)))
    .map(toModel);

  const isOpen =
    query !== '' ||
    provider.address !== null ||
    knownNames.length === 0 ||
    opened.includes(provider.id);
  const shownRest = isOpen ? rest.filter((model) => matchesQuery(model.name, query)) : [];
  const usable = shownRest.filter((model) => model.canUseTools);
  const unusable = shownRest.filter((model) => !model.canUseTools);
  const usableSections =
    provider.id === 'openrouter' && query === ''
      ? groupByVendor(usable)
      : [{ vendor: null, models: usable }];

  return {
    provider,
    isCurrent,
    known: known.filter((model) => matchesQuery(model.name, query)),
    rest: [...usableSections, { vendor: null, models: unusable }].filter(
      (section) => section.models.length > 0
    ),
    countWhenOpened: !isOpen && rest.length > 0 ? known.length + rest.length : null,
  };
}

const hasModels = (group: MenuGroup) => group.known.length > 0 || group.rest.length > 0;

/**
 * Returns one group for each provider, with the selected provider first. A search checks every
 * model and removes providers with no match. It doesn't remove a provider whose list couldn't
 * load, because that provider might have a match.
 */
export function listMenuModels(choices: MenuChoices): MenuGroup[] {
  const isCurrent = (provider: MenuProvider) => provider.id === choices.current.provider;
  const ordered = [
    ...choices.providers.filter(isCurrent),
    ...choices.providers.filter((provider) => !isCurrent(provider)),
  ];
  const groups = ordered.map((provider) => buildGroup(provider, choices));
  if (choices.query === '') return groups;
  const isListMissing = ({ provider }: MenuGroup) =>
    provider.list.status === 'loading' || provider.list.status === 'failed';
  return groups.filter((group) => hasModels(group) || isListMissing(group));
}

/**
 * Builds a row's unique ID in the menu. It includes the provider, because two providers can
 * have a model with the same name.
 */
export const buildRowValue = (provider: ModelProviderId, model: string) => `${provider}:${model}`;

/**
 * Returns true if the menu should offer to use the typed text as a model's name. It does when
 * no model found has exactly that text in its name, because the provider may have a model that
 * it doesn't list. Text with a space is only offered if the search found nothing, because it is
 * more likely a search than a name.
 */
export function canUseTypedName(groups: MenuGroup[], typed: string): boolean {
  if (typed === '') return false;
  const names = groups.flatMap(({ known, rest }) =>
    [...known, ...rest.flatMap((section) => section.models)].map((model) => model.name)
  );
  if (names.length === 0) return true;
  return (
    !/\s/.test(typed) && !names.some((name) => name.toLowerCase().includes(typed.toLowerCase()))
  );
}
