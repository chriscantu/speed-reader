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

  it('gives the close button a touch area of at least 44 by 44 px at every screen size', () => {
    const rules = [...css.matchAll(/\.sr-close\s*\{([^}]*)\}/g)].map(([, body]) => body);
    assert.strictEqual(rules.length, 1);
    for (const side of ['width', 'height']) {
      const size = Number(rules[0].match(new RegExp(`(?:^|[\\s;])${side}:\\s*(\\d+)px;`))?.[1]);
      assert.ok(size >= 44, `${side} is ${size}px`);
    }
  });
});
