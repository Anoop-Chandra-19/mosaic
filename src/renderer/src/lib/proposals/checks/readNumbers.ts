const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  hundred: '100',
};
const NUMBER_WORD = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'g');

/**
 * This matches a number on its own or as a multiplier, such as "4.5x". It doesn't match
 * digits inside a name, and it never matches only part of a number: "4.5km" doesn't match
 * as 4.
 */
const NUMBER = /(?<![a-z\d.])\d[\d,]*(?:\.\d+)?(?![a-wyz\d]|x[a-z]|\.\d)/g;

/**
 * Return the numbers in a text, written as digits. "three" and "3" both give "3", and
 * "1,200" gives "1200". Names with digits in them, such as e2e, S3 and K8s, are not
 * numbers.
 */
export function readNumbers(text: string): Set<string> {
  const normalized = text.toLowerCase().replace(NUMBER_WORD, (word) => NUMBER_WORDS[word]);
  const numbers = normalized.match(NUMBER) ?? [];
  return new Set(numbers.map((number) => number.replace(/,(?=\d{3}\b)/g, '').replace(/,$/, '')));
}
