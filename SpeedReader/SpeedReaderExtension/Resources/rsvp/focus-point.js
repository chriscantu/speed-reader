// Fixed locale so the result never depends on the reader's language settings.
const characterSegmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/**
 * Splits text into the characters a reader sees. An emoji, or a letter with a
 * separate accent, is one character even when it is stored as several code units.
 *
 * @param {string} text
 * @returns {string[]}
 */
function splitIntoCharacters(text) {
  return Array.from(characterSegmenter.segment(text), ({ segment }) => segment);
}

/**
 * Calculates the optimal recognition point (ORP) index for a word.
 * For short words (1-3 chars), returns 0 (first character).
 * For longer words, returns the index at ~30% of the word length,
 * ignoring trailing punctuation.
 *
 * @param {string} word - The word (may include trailing punctuation)
 * @returns {number} Index of the focus character, counted in visible characters
 */
export function calculateFocusPoint(word) {
  const stripped = word.replace(/[.,!?;:]+$/, '');
  const characterCount = splitIntoCharacters(stripped).length;
  if (characterCount <= 3) return 0;
  return Math.floor(characterCount * 0.3);
}

/**
 * Splits a word into three parts around the focus point:
 * before (dimmer), focus (highlighted), after (dimmer).
 *
 * @param {string} word - The word to split
 * @returns {{ before: string, focus: string, after: string }}
 */
export function splitWordAtFocus(word) {
  if (!word) return { before: '', focus: '', after: '' };
  const characters = splitIntoCharacters(word);
  const focusIndex = calculateFocusPoint(word);
  return {
    before: characters.slice(0, focusIndex).join(''),
    focus: characters[focusIndex],
    after: characters.slice(focusIndex + 1).join(''),
  };
}
