/** Returns true if the model's name contains the search text, ignoring case. */
export const matchesQuery = (model: string, query: string) =>
  model.toLowerCase().includes(query.trim().toLowerCase());

/**
 * Returns true if the model is in the list. Google's model names can start with `models/`,
 * which Mosaic removes from the list, so it is removed here before comparing.
 */
export const isModelListed = (listed: string[], model: string) =>
  listed.includes(model.replace(/^models\//, ''));

/**
 * Splits a model's name around the search text, so the matching part can be highlighted.
 * Returns null if the name does not contain it.
 */
export function findQueryInName(
  model: string,
  query: string
): { before: string; match: string; after: string } | null {
  const needle = query.trim().toLowerCase();
  const start = needle ? model.toLowerCase().indexOf(needle) : -1;
  if (start < 0) return null;
  const end = start + needle.length;
  return { before: model.slice(0, start), match: model.slice(start, end), after: model.slice(end) };
}
