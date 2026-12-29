import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateFocusPoint, splitWordAtFocus } from '../../SpeedReader/SpeedReaderExtension/Resources/rsvp/focus-point.js';

describe('calculateFocusPoint', () => {
  it('returns 0 for single-character words', () => {
    assert.strictEqual(calculateFocusPoint('I'), 0);
  });

  it('returns 0 for two-character words', () => {
    assert.strictEqual(calculateFocusPoint('it'), 0);
  });

  it('returns 0 for three-character words', () => {
    assert.strictEqual(calculateFocusPoint('the'), 0);
  });

  it('returns index at ~30% for longer words', () => {
    // "hello" length 5 → floor(5 * 0.3) = 1 → 'e'
    assert.strictEqual(calculateFocusPoint('hello'), 1);
  });

  it('calculates correctly for "comprehension"', () => {
    // "comprehension" length 13 → floor(13 * 0.3) = 3 → 'p'
    assert.strictEqual(calculateFocusPoint('comprehension'), 3);
  });

  it('calculates correctly for "reading"', () => {
    // "reading" length 7 → floor(7 * 0.3) = 2 → 'a'
    assert.strictEqual(calculateFocusPoint('reading'), 2);
  });

  it('handles words with trailing punctuation by ignoring punctuation', () => {
    // "hello," → strip punctuation → "hello" length 5 → floor(5 * 0.3) = 1
    assert.strictEqual(calculateFocusPoint('hello,'), 1);
  });

  it('handles words with trailing period', () => {
    // "world." → strip → "world" length 5 → floor(5 * 0.3) = 1
    assert.strictEqual(calculateFocusPoint('world.'), 1);
  });

  it('counts an emoji as one character', () => {
    // 3 visible characters, so the short-word rule applies
    assert.strictEqual(calculateFocusPoint('hi😀'), 0);
    // 7 visible characters → floor(7 * 0.3) = 2
    assert.strictEqual(calculateFocusPoint('👨‍👩‍👧coding'), 2);
  });

  it('counts a letter and its separate accent as one character', () => {
    // 4 visible characters → floor(4 * 0.3) = 1, same as precomposed "café"
    assert.strictEqual(calculateFocusPoint('cafe\u0301'), 1);
    assert.strictEqual(calculateFocusPoint('e\u0301te\u0301'), 0);
  });
});

describe('splitWordAtFocus', () => {
  it('splits word into before, focus, after parts', () => {
    const result = splitWordAtFocus('comprehension');
    assert.deepStrictEqual(result, {
      before: 'com',
      focus: 'p',
      after: 'rehension',
    });
  });

  it('splits single-char word correctly', () => {
    const result = splitWordAtFocus('I');
    assert.deepStrictEqual(result, {
      before: '',
      focus: 'I',
      after: '',
    });
  });

  it('splits short word correctly', () => {
    const result = splitWordAtFocus('the');
    assert.deepStrictEqual(result, {
      before: '',
      focus: 't',
      after: 'he',
    });
  });

  it('preserves trailing punctuation in after part', () => {
    const result = splitWordAtFocus('hello,');
    assert.deepStrictEqual(result, {
      before: 'h',
      focus: 'e',
      after: 'llo,',
    });
  });

  it('returns empty parts for empty string', () => {
    const result = splitWordAtFocus('');
    assert.deepStrictEqual(result, {
      before: '',
      focus: '',
      after: '',
    });
  });

  const wholeCharacterCases = [
    { name: 'a basic emoji', word: '😀', before: '', focus: '😀', after: '' },
    { name: 'an emoji with a skin tone', word: '👍🏽', before: '', focus: '👍🏽', after: '' },
    { name: 'a flag', word: '🇺🇸', before: '', focus: '🇺🇸', after: '' },
    { name: 'a family joined from several emoji', word: '👨‍👩‍👧', before: '', focus: '👨‍👩‍👧', after: '' },
    { name: 'a profession joined from two emoji', word: '👩‍💻', before: '', focus: '👩‍💻', after: '' },
    { name: 'a symbol with an emoji marker', word: '\u2764\uFE0F', before: '', focus: '\u2764\uFE0F', after: '' },
    { name: 'a letter with a separate accent', word: 'e\u0301', before: '', focus: 'e\u0301', after: '' },
    { name: 'an emoji before punctuation', word: '😀!', before: '', focus: '😀', after: '!' },
    { name: 'an emoji between letters', word: 'a😀b', before: '', focus: 'a', after: '😀b' },
    { name: 'letters before an emoji', word: 'hi😀', before: '', focus: 'h', after: 'i😀' },
    { name: 'an emoji at the focus point', word: 'a👍🏽bcd', before: 'a', focus: '👍🏽', after: 'bcd' },
    { name: 'an emoji before the focus point', word: '👩‍💻coding', before: '👩‍💻c', focus: 'o', after: 'ding' },
    { name: 'an accented letter at the focus point', word: 're\u0301sume\u0301', before: 'r', focus: 'e\u0301', after: 'sume\u0301' },
  ];

  for (const { name, word, before, focus, after } of wholeCharacterCases) {
    it(`keeps ${name} whole`, () => {
      assert.deepStrictEqual(splitWordAtFocus(word), { before, focus, after });
    });
  }

  const unchangedCases = [
    { word: 'café', before: 'c', focus: 'a', after: 'fé' },
    { word: 'don’t', before: 'd', focus: 'o', after: 'n’t' },
    { word: '“hello,”', before: '“h', focus: 'e', after: 'llo,”' },
    { word: 'state-of-the-art', before: 'stat', focus: 'e', after: '-of-the-art' },
    { word: '...', before: '', focus: '.', after: '..' },
  ];

  for (const { word, before, focus, after } of unchangedCases) {
    it(`keeps the same highlighted letter for ${word}`, () => {
      assert.deepStrictEqual(splitWordAtFocus(word), { before, focus, after });
    });
  }
});
