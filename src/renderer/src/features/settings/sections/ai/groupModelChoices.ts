import { matchesQuery } from '@/lib/model-choice/matchModelNames';
import type { ModelProviderId } from '@shared/types/modelProviders';

export interface ModelChoiceGroup {
  heading: string;
  /** The number of models, shown in the heading. Only OpenRouter's vendor groups have one. */
  count?: number;
  models: string[];
}

interface ModelChoiceSources {
  provider: ModelProviderId;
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
    models: vendorModels,
  }));
}

/**
 * Groups the models for the model field's list: the models used before, then the rest of the
 * provider's list. OpenRouter's list is grouped by vendor. Each model appears once. If there is
 * a query, only models whose names contain it are included.
 */
export function groupModelChoices({
  provider,
  used,
  listed,
  query,
}: ModelChoiceSources): ModelChoiceGroup[] {
  const rest = listed.filter((model) => !used.includes(model) && matchesQuery(model, query));
  const groups: ModelChoiceGroup[] = [];

  const usedMatches = used.filter((model) => matchesQuery(model, query));
  if (usedMatches.length > 0) groups.push({ heading: 'Used before', models: usedMatches });
  if (provider === 'openrouter') {
    groups.push(...groupByVendor(rest));
  } else if (rest.length > 0) {
    const heading = provider === 'openaiCompatible' ? 'On this server' : 'From your key';
    groups.push({ heading, models: rest });
  }
  return groups;
}
