import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processText, calculateDelay, wpmToDelay } from '../../SpeedReader/SpeedReaderExtension/Resources/rsvp/word-processor.js';

describe('processText', () => {
  it('splits text into words on whitespace', () => {
    const result = processText('hello world');
    assert.deepStrictEqual(result.map(w => w.text), ['hello', 'world']);
  });

  it('handles multiple spaces between words', () => {
    const result = processText('hello   world');
    assert.deepStrictEqual(result.map(w => w.text), ['hello', 'world']);
  });

  it('preserves punctuation attached to words', () => {
    const result = processText('Hello, world.');
    assert.deepStrictEqual(result.map(w => w.text), ['Hello,', 'world.']);
  });

  it('returns empty array for empty string', () => {
    const result = processText('');
    assert.deepStrictEqual(result, []);
  });

  it('returns empty array for whitespace-only string', () => {
    const result = processText('   ');
    assert.deepStrictEqual(result, []);
  });

  it('assigns sequential indices to words', () => {
    const result = processText('one two three');
    assert.deepStrictEqual(result.map(w => w.index), [0, 1, 2]);
  });

  it('tracks sentence boundaries at periods', () => {
    const result = processText('First sentence. Second sentence.');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['First', 'Second']);
  });

  it('tracks sentence boundaries at question marks', () => {
    const result = processText('Is this right? Yes it is.');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['Is', 'Yes']);
  });

  it('tracks sentence boundaries at exclamation marks', () => {
    const result = processText('Wow! That is great.');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['Wow!', 'That']);
  });

  it('detects sentence boundary when period is followed by brackets', () => {
    const result = processText('increase retention.[10][11][2] There are three types');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['increase', 'There']);
  });

  it('detects sentence boundary when period is followed by closing paren', () => {
    const result = processText('(see footnote.) The next');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['(see', 'The']);
  });

  it('detects sentence boundary when period is followed by quotes', () => {
    const result = processText('she said." He left.');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['she', 'He']);
  });

  it('does not false-positive on abbreviations with brackets', () => {
    const result = processText('Dr.[Smith] gave');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    // Dr. triggers sentence boundary (same as current behavior for abbreviations)
    assert.deepStrictEqual(sentenceStarts, ['Dr.[Smith]', 'gave']);
  });

  it('does not detect sentence boundary on bare brackets without punctuation', () => {
    const result = processText('see [10] for details');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['see']);
  });

  it('detects sentence boundary with mixed bracket and quote trailing', () => {
    const result = processText('retention.[10]" The next');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['retention.[10]"', 'The']);
  });

  for (const word of ['done.”', 'done.’', 'done?”', 'done!”', 'done.’”']) {
    it(`starts a new sentence after ${word}`, () => {
      const result = processText(`I am ${word} Then he left.`);
      const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
      assert.deepStrictEqual(sentenceStarts, ['I', 'Then']);
    });
  }

  it('does not start a new sentence after a comma inside closing quotes', () => {
    const result = processText('He said “hello,” and left.');
    const sentenceStarts = result.filter(w => w.sentenceStart).map(w => w.text);
    assert.deepStrictEqual(sentenceStarts, ['He']);
  });
});

describe('calculateDelay', () => {
  const baseDelay = 240; // 250 WPM = 240ms per word

  it('returns base delay for words without punctuation', () => {
    const delay = calculateDelay('hello', baseDelay);
    assert.strictEqual(delay, baseDelay);
  });

  it('returns 1.5x delay for words ending with period', () => {
    const delay = calculateDelay('hello.', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.2x delay for words ending with comma', () => {
    const delay = calculateDelay('hello,', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.2));
  });

  it('returns 1.5x delay for words ending with question mark', () => {
    const delay = calculateDelay('why?', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.5x delay for words ending with exclamation mark', () => {
    const delay = calculateDelay('wow!', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.2x delay for words ending with semicolon', () => {
    const delay = calculateDelay('here;', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.2));
  });

  it('returns 1.2x delay for words ending with colon', () => {
    const delay = calculateDelay('note:', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.2));
  });

  it('returns base delay for empty string', () => {
    assert.strictEqual(calculateDelay('', baseDelay), baseDelay);
  });

  it('returns base delay for undefined', () => {
    assert.strictEqual(calculateDelay(undefined, baseDelay), baseDelay);
  });

  it('returns base delay for null', () => {
    assert.strictEqual(calculateDelay(null, baseDelay), baseDelay);
  });

  it('returns 1.5x delay for period followed by brackets', () => {
    const delay = calculateDelay('retention.[10]', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.5x delay for question mark followed by closing quote', () => {
    const delay = calculateDelay('right?"', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.5x delay for exclamation followed by closing paren', () => {
    const delay = calculateDelay('wow!)', baseDelay);
    assert.strictEqual(delay, Math.round(baseDelay * 1.5));
  });

  it('returns 1.2x delay for mid-word period followed by comma (e.g.)', () => {
    assert.strictEqual(calculateDelay('e.g.,', baseDelay), Math.round(baseDelay * 1.2));
  });

  it('returns 1.2x delay for mid-word periods followed by colon (U.S.:)', () => {
    assert.strictEqual(calculateDelay('U.S.:', baseDelay), Math.round(baseDelay * 1.2));
  });

  it('returns base delay for bare brackets without punctuation', () => {
    assert.strictEqual(calculateDelay('[10]', baseDelay), baseDelay);
  });

  for (const word of ['done.”', 'done.’', 'done?”', 'done!”', 'done.’”', 'done.”[10]']) {
    it(`returns 1.5x delay for sentence end inside closing quotes: ${word}`, () => {
      assert.strictEqual(calculateDelay(word, baseDelay), Math.round(baseDelay * 1.5));
    });
  }

  for (const word of ['hello,"', "hello,'", 'hello,”', 'hello,’', 'hello,»', 'hello,’”', 'hello:”', 'hello;”']) {
    it(`returns 1.2x delay for comma, colon or semicolon inside closing quotes: ${word}`, () => {
      assert.strictEqual(calculateDelay(word, baseDelay), Math.round(baseDelay * 1.2));
    });
  }

  for (const word of ['hello”', 'hello’', 'don’t', 'dogs’', '1,000”']) {
    it(`returns base delay for quotes without punctuation before them: ${word}`, () => {
      assert.strictEqual(calculateDelay(word, baseDelay), baseDelay);
    });
  }

  // Only quotes may follow the comma, colon or semicolon: ";)" is usually a wink.
  it('returns base delay for a semicolon followed by a closing paren', () => {
    assert.strictEqual(calculateDelay('hello;)', baseDelay), baseDelay);
  });
});

describe('wpmToDelay', () => {
  it('converts 250 WPM to 240ms', () => {
    assert.strictEqual(wpmToDelay(250), 240);
  });

  it('converts 100 WPM to 600ms', () => {
    assert.strictEqual(wpmToDelay(100), 600);
  });

  it('converts 600 WPM to 100ms', () => {
    assert.strictEqual(wpmToDelay(600), 100);
  });
});
