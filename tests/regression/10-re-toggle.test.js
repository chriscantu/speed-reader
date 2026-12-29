// tests/regression/10-re-toggle.test.js
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestPage, ensureOverlayClosed, ensurePaused, queryState, toggle, clickOverlay, waitFor, execJS } from './helpers.js';

describe('Re-toggle Cycle', () => {
  before(async () => {
    await setupTestPage();
    await ensureOverlayClosed();
    execJS("window.getSelection().removeAllRanges()");
  });

  it('open, play, pause, close, re-open resumes at the same word', async () => {
    // Open
    toggle();
    await waitFor(async () => (await queryState()).overlayOpen === true, { timeout: 8000 });

    const { currentIndex: indexOnOpen } = await queryState();

    // Play until at least one word has passed, then pause so the position holds still
    clickOverlay('.sr-btn-play');
    await waitFor(async () => (await queryState()).currentIndex > indexOnOpen, { timeout: 3000 });
    await ensurePaused();
    const { currentIndex: indexBeforeClose } = await queryState();
    assert.ok(indexBeforeClose > 0, `Expected a position past the first word, got: ${indexBeforeClose}`);

    // Close
    clickOverlay('.sr-close');
    await waitFor(async () => (await queryState()).overlayOpen === false, { timeout: 5000 });

    // Re-open
    toggle();
    await waitFor(async () => (await queryState()).overlayOpen === true, { timeout: 8000 });

    const state = await queryState();
    assert.strictEqual(state.overlayOpen, true);
    assert.strictEqual(state.currentIndex, indexBeforeClose, 'Expected re-open to resume where reading stopped');
    assert.ok(state.wordText.length > 0, 'Expected a word after re-open');
    assert.ok(state.wordCount > 0, 'Expected positive word count after re-open');
  });

  it('toggle closes overlay cleanly', async () => {
    toggle();
    await waitFor(async () => (await queryState()).overlayOpen === false, { timeout: 5000 });

    const state = await queryState();
    assert.strictEqual(state.overlayOpen, false);
  });
});
