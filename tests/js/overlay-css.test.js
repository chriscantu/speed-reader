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
});
