/** The characters that separate the parts of a model's name. A search ignores them. */
const SEPARATOR = /[\s\-._:/]/;

/** Text in lower case without separators, and where each of its characters was in the original. */
interface SearchableText {
  characters: string;
  positions: number[];
}

function buildSearchableText(text: string): SearchableText {
  const kept = [...text.split('').entries()].filter(([, character]) => !SEPARATOR.test(character));
  return {
    // Only the first character is used, because a few letters become two in lower case.
    characters: kept.map(([, character]) => character.toLowerCase()[0]).join(''),
    positions: kept.map(([position]) => position),
  };
}

const splitIntoWords = (query: string): string[] =>
  query
    .split(/\s+/)
    .map((word) => buildSearchableText(word).characters)
    .filter((word) => word !== '');

/**
 * Returns true if the model's name contains every word of the search, in any order. Case and
 * separators are ignored, so "gpt6" and "GPT 6" both find `gpt-6`.
 */
export function matchesQuery(model: string, query: string): boolean {
  const { characters } = buildSearchableText(model);
  return splitIntoWords(query).every((word) => characters.includes(word));
}

/**
 * Returns true if the model is in the list. Google's model names can start with `models/`,
 * which Mosaic removes from the list, so it is removed here before comparing.
 */
export const isModelListed = (listed: string[], model: string) =>
  listed.includes(model.replace(/^models\//, ''));

/** A piece of a model's name, and whether it matches the search. */
export interface NamePart {
  text: string;
  isMatch: boolean;
}

/**
 * Splits a model's name into the parts that match a word of the search and the parts that
 * don't, so the matches can be highlighted. Each word is highlighted where it first appears.
 */
export function splitNameAtMatches(name: string, query: string): NamePart[] {
  const { characters, positions } = buildSearchableText(name);
  const isMatched = new Array<boolean>(name.length).fill(false);
  for (const word of splitIntoWords(query)) {
    const start = characters.indexOf(word);
    // The separators inside a match are highlighted too, such as the "-" when "gpt6" finds "gpt-6".
    if (start >= 0) isMatched.fill(true, positions[start], positions[start + word.length - 1] + 1);
  }

  const parts: NamePart[] = [];
  name.split('').forEach((character, position) => {
    const last = parts.at(-1);
    if (last?.isMatch === isMatched[position]) last.text += character;
    else parts.push({ text: character, isMatch: isMatched[position] });
  });
  return parts;
}
