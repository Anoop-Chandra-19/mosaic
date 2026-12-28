import { matchesQuery } from '@/lib/model-choice/matchModelNames';
import type { ModelProviderId } from '@shared/types/modelProviders';

export interface ModelChoice {
  model: string;
  /** The label at the end of the row, such as "Mosaic’s pick". */
  tag?: string;
}

export interface ModelChoiceGroup {
  /** Null for the group with Mosaic's pick, which has no heading. */
  heading: string | null;
  /** The number of models, shown in the heading. Only OpenRouter's vendor groups have one. */
  count?: number;
  choices: ModelChoice[];
}

interface ModelChoiceSources {
  provider: ModelProviderId;
  /** Mosaic's pick for the provider, or null for an OpenAI-compatible server. */
  suggested: string | null;
  /** Models the assistant has run with on this provider, the most recent first. */
  used: string[];
  /** The provider's models, newest first. Empty if the list hasn't loaded. */
  listed: string[];
  query: string;
}

/** OpenRouter's names start with their vendor: "anthropic/claude-sonnet-5". */
function groupByVendor(models: string[]): ModelChoiceGroup[] {
  const byVendor = new Map<string, string[]>();
  for (const model of models) {
    const vendor = model.split('/')[0];
    byVendor.set(vendor, [...(byVendor.get(vendor) ?? []), model]);
  }
  return [...byVendor].map(([vendor, vendorModels]) => ({
    heading: vendor,
    count: vendorModels.length,
    choices: vendorModels.map((model) => ({ model })),
  }));
}

/**
 * Groups the models for the model field's list: Mosaic's pick, then the models used before,
 * then the rest of the provider's list. OpenRouter's list is grouped by vendor. Each model
 * appears once. If there is a query, only models whose names contain it are included.
 */
export function groupModelChoices({
  provider,
  suggested,
  used,
  listed,
  query,
}: ModelChoiceSources): ModelChoiceGroup[] {
  const usedBefore = used.filter((model) => model !== suggested);
  const shown = new Set<string | null>([suggested, ...usedBefore]);
  const rest = listed.filter((model) => !shown.has(model) && matchesQuery(model, query));
  const groups: ModelChoiceGroup[] = [];

  if (suggested !== null && matchesQuery(suggested, query)) {
    groups.push({ heading: null, choices: [{ model: suggested, tag: 'Mosaic’s pick' }] });
  }
  const usedMatches = usedBefore.filter((model) => matchesQuery(model, query));
  if (usedMatches.length > 0) {
    groups.push({ heading: 'Used before', choices: usedMatches.map((model) => ({ model })) });
  }
  if (provider === 'openrouter') {
    groups.push(...groupByVendor(rest));
  } else if (rest.length > 0) {
    const heading = provider === 'openaiCompatible' ? 'On this server' : 'From your key';
    groups.push({ heading, choices: rest.map((model) => ({ model })) });
  }
  return groups;
}
