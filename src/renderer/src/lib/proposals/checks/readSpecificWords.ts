/** This matches a word, with the dots and signs that names contain: Node.js, C++, C#, gRPC-Web. */
const WORD = /[A-Za-z0-9][A-Za-z0-9.+#'-]*[A-Za-z0-9+#]|[A-Za-z0-9]/g;

/**
 * This matches the text before a word that starts a sentence: no text at all, the end of
 * another sentence, or a new line. New lines count because several bullets can be checked
 * as one text with a line each, and every bullet starts with a capital.
 */
const SENTENCE_START = /(?:^|\n\s*|[.!?:;]\s+)$/;

/**
 * Check whether a word is an acronym, a name with digits in it (S3, K8s), or a capitalised
 * word that doesn't start a sentence.
 */
function isSpecificWord(word: string, textBefore: string): boolean {
  return (
    /^[A-Z]{2,}/.test(word) ||
    /[A-Za-z]\d|\d[A-Za-z]/.test(word) ||
    (/^[A-Z]/.test(word) && !SENTENCE_START.test(textBefore))
  );
}

/** Return the words in a text that look like names, places, tools or acronyms. */
export function readSpecificWords(text: string): string[] {
  return [...text.matchAll(WORD)]
    .filter((match) => isSpecificWord(match[0], text.slice(0, match.index)))
    .map((match) => match[0]);
}

/** Return every word in a text, in lower case, to look up whether the text has a word. */
export function readWordSet(text: string): Set<string> {
  return new Set((text.match(WORD) ?? []).map((word) => word.toLowerCase()));
}
