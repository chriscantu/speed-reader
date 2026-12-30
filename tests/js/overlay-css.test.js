import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const OVERLAY_CSS = new URL('../../SpeedReader/SpeedReaderExtension/Resources/rsvp/overlay.css', import.meta.url);
const css = readFileSync(OVERLAY_CSS, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('overlay.css', () => {
  // Safari hides Adaptive Dark Mode's recoloring from scripts, so only the opt-out itself can be tested.
  it('opts the whole reader out of Adaptive Dark Mode, whatever the paper', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*color-scheme:[^{}]*)\}/g)];
    assert.deepStrictEqual(rules.map(([, selector]) => selector.trim()), [':host']);
    assert.match(rules[0][2], /color-scheme:\s*light only;/);
  });

  const MIN_TOUCH_PX = 44;
  const BUTTONS = ['.sr-close', '.sr-btn', '.sr-btn-play', '.sr-font-size-btn', '.sr-tip-dismiss'];

  // Every size set for the selector, including in media queries, so no screen size can drop below the minimum.
  function sizesOf(selector, side) {
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, ruleSelector]) => ruleSelector.trim() === selector)
      .flatMap(([, , body]) => [...body.matchAll(new RegExp(`(?:^|[\\s;])(?:min-)?${side}:\\s*([^;]+);`, 'g'))])
      .map(([, size]) => size);
  }

  for (const selector of BUTTONS) {
    it(`gives ${selector} a touch area of at least 44 by 44 px at every screen size`, () => {
      for (const side of ['width', 'height']) {
        const sizes = sizesOf(selector, side);
        assert.ok(sizes.length > 0, `${selector} sets no ${side}`);
        // Only plain px values can be compared here, so any other unit fails instead of being skipped.
        const isBigEnough = (size) => /^\d+px$/.test(size) && parseInt(size, 10) >= MIN_TOUCH_PX;
        assert.ok(sizes.every(isBigEnough), `${selector} ${side} is ${sizes.join(', ')}`);
      }
    });
  }

  // Without these, a phone in landscape cuts off the top of the reader, including the close button.
  it('scrolls a reader taller than the screen and keeps the close button in view', () => {
    const ruleBody = (selector) => css.match(new RegExp(`(?:^|\\})\\s*\\${selector}\\s*\\{([^}]*)\\}`))[1];
    assert.match(css, /--sr-card-margin:\s*32px;/);
    assert.match(ruleBody('.sr-card'), /max-height:\s*calc\(100% - var\(--sr-card-margin\)\);/);
    assert.match(ruleBody('.sr-card'), /max-width:\s*calc\(100vw - var\(--sr-card-margin\)\);/);
    assert.match(ruleBody('.sr-card'), /padding:\s*var\(--sr-card-padding\);/);
    assert.match(ruleBody('.sr-card'), /overflow-y:\s*auto;/);
    assert.match(ruleBody('.sr-header'), /position:\s*sticky;/);
    // Sticky offsets start inside the card's padding, so 0 would push the header down over the word.
    assert.match(ruleBody('.sr-header'), /top:\s*calc\(-1 \* var\(--sr-card-padding\)\);/);
  });

  // A fitted backdrop is narrower than a wide page, which 100vw follows.
  it('keeps a fitted reader card inside the backdrop rather than the page', () => {
    assert.match(css, /\.sr-backdrop\[data-fitted\] \.sr-card \{\s*max-width:\s*calc\(100% - var\(--sr-card-margin\)\);\s*\}/);
  });

  it('uses the compact phone layout in landscape too, so the play button is visible without scrolling', () => {
    assert.match(css, /@media \(max-width: 480px\), \(max-height: 480px\) \{/);
  });
});
