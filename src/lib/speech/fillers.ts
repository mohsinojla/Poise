// M2 filler detection — rules, no ML. It was never an ML problem: case-insensitive
// whole-word matching against a maintained list that deliberately includes
// South-Asian English fillers (matlab, yaar, na) that Western tools miss.

const SINGLE_FILLERS = new Set([
  "um",
  "uh",
  "like",
  "basically",
  "actually",
  "literally",
  "matlab",
  "yaar",
  "na",
]);

// Multi-word fillers, longest first so they win over any single-word overlap.
const PHRASE_FILLERS: string[][] = [["you", "know"]];

/** The full maintained list, surfaced in the UI / report. */
export const FILLER_LIST: string[] = [
  ...PHRASE_FILLERS.map((p) => p.join(" ")),
  ...SINGLE_FILLERS,
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\s']/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Returns the filler words found in a text segment, in order of appearance.
 * Pure and idempotent — callers pass only newly-finalised speech so each filler
 * is counted exactly once.
 */
export function detectFillers(text: string): string[] {
  const tokens = tokenize(text);
  const found: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    let matchedPhrase = false;
    for (const phrase of PHRASE_FILLERS) {
      if (
        i + phrase.length <= tokens.length &&
        phrase.every((word, j) => tokens[i + j] === word)
      ) {
        found.push(phrase.join(" "));
        i += phrase.length - 1;
        matchedPhrase = true;
        break;
      }
    }
    if (matchedPhrase) continue;
    if (SINGLE_FILLERS.has(tokens[i])) found.push(tokens[i]);
  }

  return found;
}
