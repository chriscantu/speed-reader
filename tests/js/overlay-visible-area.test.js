import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { RSVPOverlay } from '../../SpeedReader/SpeedReaderExtension/Resources/rsvp/overlay.js';

// Just enough DOM for the reader to build itself. Layout is measured in Safari, not here.
function fakeElement() {
  const element = new EventTarget();
  return Object.assign(element, {
    style: {},
    clientWidth: 0,
    scrollWidth: 0,
    attributes: new Set(),
    setAttribute(name) { element.attributes.add(name); },
    removeAttribute(name) { element.attributes.delete(name); },
    toggleAttribute(name, on) { element[on ? 'setAttribute' : 'removeAttribute'](name); },
    appendChild(child) { child.parentNode = element; },
    removeChild(child) { child.parentNode = null; },
    attachShadow: fakeElement,
    querySelector: () => null,
    getBoundingClientRect: () => ({ width: 0 }),
  });
}

// Numbers measured on an iPad in a narrow window, on a page 1120px wide shown at 0.727 zoom.
const NARROW_WINDOW = { offsetLeft: 0, offsetTop: 0, width: 792, height: 1397 };

const boxOf = ({ style }) => ({ left: style.left, top: style.top, width: style.width, height: style.height });

describe('reader placement', () => {
  const originals = {};
  let viewport;
  let reader;

  beforeEach(async () => {
    for (const name of ['window', 'document', 'browser']) originals[name] = globalThis[name];
    viewport = Object.assign(new EventTarget(), NARROW_WINDOW);
    globalThis.window = { visualViewport: viewport };
    globalThis.document = Object.assign(fakeElement(), { createElement: fakeElement, createTextNode: fakeElement, body: fakeElement() });
    const area = { get: async () => ({ sr_chunkSizeTipSeen: true }), set: async () => {}, remove: async () => {} };
    globalThis.browser = {
      storage: { sync: area, local: area },
      runtime: { getURL: (path) => path, sendMessage: async () => ({}) },
    };
    reader = new RSVPOverlay();
    await reader.open('One two three.', 'Title');
  });

  afterEach(() => {
    reader.close();
    Object.assign(globalThis, originals);
  });

  it('covers only the visible part of a page wider than the window', () => {
    const { style } = reader.elements.backdrop;
    assert.deepStrictEqual(boxOf({ style }), { left: '0px', top: '0px', width: '792px', height: '1397px' });
    // Without these, a right-to-left page would ignore `left`.
    assert.deepStrictEqual([style.right, style.bottom], ['auto', 'auto']);
    assert.ok(reader.elements.backdrop.attributes.has('data-fitted'));
  });

  for (const type of ['resize', 'scroll']) {
    it(`follows the visible area on ${type}`, () => {
      Object.assign(viewport, { offsetLeft: 120, offsetTop: 340, width: 390, height: 700 });
      viewport.dispatchEvent(new Event(type));
      assert.deepStrictEqual(boxOf(reader.elements.backdrop), {
        left: '120px', top: '340px', width: '390px', height: '700px',
      });
    });
  }

  // Zoomed far in, the visible area is narrower than the controls, so fitting inside it would clip them.
  it('goes back to the stylesheet placement, which can be panned, when zoomed far in', () => {
    Object.assign(viewport, { width: 279 });
    viewport.dispatchEvent(new Event('resize'));
    const { style } = reader.elements.backdrop;
    assert.deepStrictEqual(boxOf({ style }), { left: '', top: '', width: '', height: '' });
    assert.deepStrictEqual([style.right, style.bottom], ['', '']);
    assert.ok(!reader.elements.backdrop.attributes.has('data-fitted'));
  });

  it('fits the visible area again after zooming back out', () => {
    for (const width of [279, 280]) {
      viewport.width = width;
      viewport.dispatchEvent(new Event('resize'));
    }
    const { backdrop } = reader.elements;
    assert.deepStrictEqual(boxOf(backdrop), { left: '0px', top: '0px', width: '280px', height: '1397px' });
    assert.ok(backdrop.attributes.has('data-fitted'));
  });

  it('shrinks a long word again when the visible area gets narrower', () => {
    const { wordArea, wordContainer } = reader.elements;
    wordArea.clientWidth = 300;
    wordContainer.scrollWidth = 400;
    viewport.width = 390;
    viewport.dispatchEvent(new Event('resize'));
    assert.strictEqual(wordContainer.style.transform, 'scale(0.75)');
  });

  it('still opens and closes where the browser has no visual viewport', async () => {
    reader.close();
    globalThis.window = {};
    await reader.open('One two three.', 'Title');
    assert.deepStrictEqual(boxOf(reader.elements.backdrop), {
      left: undefined, top: undefined, width: undefined, height: undefined,
    });
    reader.close();
    assert.strictEqual(reader.host, null);
  });

  it('stops following the visible area once closed', () => {
    const { backdrop } = reader.elements;
    reader.close();
    viewport.width = 390;
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
    assert.strictEqual(backdrop.style.width, '792px');
  });
});
