import { RSVPStateMachine } from './state-machine.js';
import { FONT_SIZE_DEFAULT, FONT_SIZE_STEP, ALIGNMENT_DEFAULT, PAPER_DEFAULT, clampWpm, clampFontSize, validateAlignment, validatePaper, MIN_FITTED_WIDTH_PX } from './settings-defaults.js';
import { save, restore, clear } from './reading-position.js';

export class RSVPOverlay {
  constructor() {
    this.state = new RSVPStateMachine();
    this.timerId = null;
    this.title = '';
    this.settings = {
      paper: PAPER_DEFAULT,
      font: 'system',
      fontSize: FONT_SIZE_DEFAULT,
      alignment: ALIGNMENT_DEFAULT,
    };
    this.host = null;
    this.shadow = null;
    this.elements = {};
    this._boundKeyHandler = null;
    this._boundViewportHandler = null;
    this._scrubFromIndex = undefined;
    this._autoSaveTimerId = null;
    this._url = '';
    this._text = '';
    this._savePending = Promise.resolve();
  }

  async open(text, title, settings = {}, url = '') {
    if (this.host) {
      this.close();
    }

    Object.assign(this.settings, settings);
    this.title = title || '';
    this._url = url;
    this._text = text;
    this.state.init(text, {
      wpm: settings.wpm,
      punctuationPause: settings.punctuationPause ?? true,
      chunkSize: settings.chunkSize,
    });

    if (this.state.words.length === 0) {
      this._showPageToast('No readable content found.');
      return;
    }

    // Restore saved reading position if available
    if (url) {
      try {
        const savedIndex = await restore(url, text);
        if (savedIndex !== null) {
          this.state.seekTo(savedIndex);
        }
      } catch (e) {
        console.warn('[SpeedReader] Failed to restore reading position:', e.message || e);
        this._showPageToast('Could not restore your reading position. Starting from the beginning.');
      }
    }

    this._createDOM();
    this._bindEvents();
    this._followVisibleArea();
    this._renderWord();
    this._updateProgress();
    this._maybeShowTip();
  }

  updateSettings(settings) {
    if (typeof settings.fontSize === 'number') {
      settings.fontSize = clampFontSize(settings.fontSize);
    }
    Object.assign(this.settings, settings);

    if (this.host) {
      // Paper bypasses _syncHostAttr: unlike font, paper has no 'system' state —
      // the attribute must always be present so the CSS :host([data-paper=...])
      // selector matches and tokens resolve.
      if (settings.paper !== undefined) {
        this.host.setAttribute('data-paper', validatePaper(settings.paper));
      }
      this._syncHostAttr('data-font', settings.font);
      // Alignment bypasses _syncHostAttr intentionally: unlike font, alignment
      // has no 'system' state — the attribute must always be present for the
      // CSS grid selector to match.
      if (settings.alignment !== undefined) {
        this.host.setAttribute('data-alignment', validateAlignment(settings.alignment));
      }
    }

    if (typeof settings.fontSize === 'number' && this.shadow) {
      this._syncFontSizeOverride(settings.fontSize);
      if (this.elements.fontSizeValue) {
        this.elements.fontSizeValue.textContent = settings.fontSize + 'px';
      }
    }

    // WPM and punctuationPause take effect on the next tick.
    // Update the state machine and sync the WPM slider UI.
    if (typeof settings.wpm === 'number') {
      this.state.wpm = clampWpm(settings.wpm);
      if (this.elements.wpmLabel) {
        this.elements.wpmLabel.textContent = this.state.wpm + ' wpm';
      }
      if (this.elements.slider) {
        this.elements.slider.value = this.state.wpm;
      }
    }
    if (settings.punctuationPause !== undefined) {
      this.state.punctuationPause = settings.punctuationPause;
    }
    if (typeof settings.chunkSize === 'number') {
      this.state.rebuildChunks(settings.chunkSize);
      this.pause();
      this._renderWord();
      this._updateProgress();
    }
  }

  // Set or remove a host attribute based on whether value is a non-system string.
  _syncHostAttr(attr, value) {
    if (value === undefined) return;
    if (value && value !== 'system') {
      this.host.setAttribute(attr, value);
    } else {
      this.host.removeAttribute(attr);
    }
  }

  // Apply or remove the font-size override <style> in the shadow DOM.
  // Class 'sr-font-override' is used by updateSettings() to find and replace this element.
  _syncFontSizeOverride(fontSize) {
    var existing = this.shadow.querySelector('.sr-font-override');
    if (fontSize !== FONT_SIZE_DEFAULT) {
      var css = ':host { --sr-word-size: ' + fontSize + 'px; }';
      if (existing) {
        existing.textContent = css;
      } else {
        var style = document.createElement('style');
        style.className = 'sr-font-override';
        style.textContent = css;
        this.shadow.appendChild(style);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  // `position: fixed` covers the whole page layout, which is bigger than the screen when a page is
  // wider than a narrow iPad window. The visual viewport is the part the reader can actually see.
  _followVisibleArea() {
    const viewport = window.visualViewport;
    // Without the API, the stylesheet's `inset: 0` still places the reader.
    if (!viewport) return;

    this._boundViewportHandler = (event) => {
      // Zoomed in further than this, the controls would be clipped. Empty values hand placement
      // back to the stylesheet, where the reader keeps its size and can be panned.
      const fits = viewport.width >= MIN_FITTED_WIDTH_PX;
      const px = (value) => (fits ? value + 'px' : '');
      Object.assign(this.elements.backdrop.style, {
        left: px(viewport.offsetLeft),
        top: px(viewport.offsetTop),
        width: px(viewport.width),
        height: px(viewport.height),
        right: fits ? 'auto' : '',
        bottom: fits ? 'auto' : '',
      });
      // The stylesheet caps the card at 100vw, which follows the wide page rather than the backdrop.
      this.elements.card.style.maxWidth = fits ? 'calc(100% - 32px)' : '';
      // A new width can change how far a long word must shrink to fit.
      if (event?.type === 'resize') this._scaleWordToFit();
    };
    this._boundViewportHandler();
    viewport.addEventListener('resize', this._boundViewportHandler);
    viewport.addEventListener('scroll', this._boundViewportHandler);
  }

  _unfollowVisibleArea() {
    if (!this._boundViewportHandler) return;
    window.visualViewport.removeEventListener('resize', this._boundViewportHandler);
    window.visualViewport.removeEventListener('scroll', this._boundViewportHandler);
    this._boundViewportHandler = null;
  }

  close() {
    this._unfollowVisibleArea();
    this._stopAutoSave();
    this.pause();
    if (this.host && this.host.parentNode) {
      this.host.parentNode.removeChild(this.host);
    }
    this.host = null;
    this.shadow = null;
    this.elements = {};
    this._url = '';
    this._text = '';
    if (this._boundKeyHandler) {
      document.removeEventListener('keydown', this._boundKeyHandler);
      this._boundKeyHandler = null;
    }
  }

  play() {
    this._dismissTip();
    this.state.play();
    this._updatePlayButton();
    this._hideContext();
    this._startLoop();
    this._startAutoSave();
  }

  pause() {
    this.state.pause();
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this._stopAutoSave();
    this._updatePlayButton();
    this._showContext();
    this._savePosition();
  }

  togglePlayPause() {
    if (this.state.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  prevSentence() {
    this.state.prevSentence();
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this._updatePlayButton();
    this._showContext();
    this._renderWord();
    this._updateProgress();
  }

  nextSentence() {
    this.state.nextSentence();
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this._updatePlayButton();
    this._showContext();
    this._renderWord();
    this._updateProgress();
  }

  adjustWpm(delta) {
    this.state.adjustWpm(delta);
    if (this.elements.wpmLabel) {
      this.elements.wpmLabel.textContent = this.state.wpm + ' wpm';
    }
    if (this.elements.slider) {
      this.elements.slider.value = this.state.wpm;
    }
  }

  adjustFontSize(delta) {
    var current = this.settings.fontSize || FONT_SIZE_DEFAULT;
    var newSize = clampFontSize(current + delta);
    this.settings.fontSize = newSize;
    this._syncFontSizeOverride(newSize);
    if (this.elements.fontSizeValue) {
      this.elements.fontSizeValue.textContent = newSize + 'px';
    }
    this._persistFontSize(newSize);
    this._scaleWordToFit();
  }

  // Persist to browser.storage.sync (extension's source of truth) AND relay to
  // native app via background script so the SwiftUI settings UI stays in sync.
  _persistFontSize(fontSize) {
    browser.storage.sync.set({ fontSize: fontSize }).catch(function(err) {
      console.warn('[SpeedReader] Failed to persist font size to storage:', err.message || err);
    });
    browser.runtime.sendMessage({
      action: 'save-settings',
      settings: { fontSize: fontSize },
    }).catch(function(err) {
      console.warn('[SpeedReader] Failed to save font size to native:', err.message || err);
    });
  }

  _savePosition() {
    if (!this._url || this.state.currentIndex === 0) return;
    this._savePending = this._savePending
      .then(() => save(this._url, this._text, this.state.currentIndex, this.state.words.length))
      .catch((err) => {
        console.warn('[SpeedReader] Failed to save reading position:', err.message || err);
        this._showPageToast('Could not save your reading position.');
      });
  }

  _startAutoSave() {
    this._stopAutoSave();
    this._autoSaveTimerId = setInterval(() => {
      this._savePosition();
    }, 30000);
  }

  _stopAutoSave() {
    if (this._autoSaveTimerId !== null) {
      clearInterval(this._autoSaveTimerId);
      this._autoSaveTimerId = null;
    }
  }

  _startLoop() {
    this._renderWord();
    this._updateProgress();

    const result = this.state.tick();
    if (result.done) {
      const url = this._url;
      this._url = '';  // prevent pause() from saving a position we're about to clear
      this.pause();
      if (url) {
        clear(url).catch((err) => {
          console.warn('[SpeedReader] Failed to clear reading position:', err.message || err);
          this._showPageToast('Could not clear saved reading position.');
        });
      }
      return;
    }

    this.timerId = setTimeout(() => {
      this._startLoop();
    }, result.delay);
  }

  _renderWord() {
    const display = this.state.currentDisplay();

    if (display.isChunk) {
      // Chunk mode: hide ORP spans, show plain text
      if (this.elements.wordBefore) this.elements.wordBefore.textContent = '';
      if (this.elements.wordFocus) this.elements.wordFocus.textContent = '';
      if (this.elements.wordAfter) this.elements.wordAfter.textContent = '';
      if (this.elements.chunkText) {
        this.elements.chunkText.textContent = display.text;
        this.elements.chunkText.style.display = '';
      }
    } else {
      // ORP mode: hide chunk span, show split word
      if (this.elements.chunkText) this.elements.chunkText.style.display = 'none';
      if (this.elements.wordBefore) this.elements.wordBefore.textContent = display.before;
      if (this.elements.wordFocus) this.elements.wordFocus.textContent = display.focus;
      if (this.elements.wordAfter) this.elements.wordAfter.textContent = display.after;
    }

    // Chunk mode forces centered alignment — ORP anchor has no meaning with plain text
    if (display.isChunk) {
      this.host.setAttribute('data-alignment', 'center');
    } else {
      this.host.setAttribute('data-alignment', validateAlignment(this.settings.alignment));
    }

    this._scaleWordToFit();
  }

  // Scale the word container down when the text overflows the word area width.
  // Uses CSS transform so layout dimensions stay stable.
  _scaleWordToFit() {
    const container = this.elements.wordContainer;
    const area = this.elements.wordArea;
    if (!container || !area) return;

    // Reset any previous scale so measurements reflect true size.
    container.style.transform = '';
    const areaWidth = area.clientWidth;
    // Use scrollWidth for grid/block layouts, but fall back to
    // getBoundingClientRect for max-content containers (chunk mode)
    // where scrollWidth may be clamped by the flex parent.
    const textWidth = Math.max(container.scrollWidth, container.getBoundingClientRect().width);
    if (textWidth > areaWidth) {
      const scale = Math.max(areaWidth / textWidth, 0.3);
      container.style.transform = 'scale(' + scale + ')';
    }
  }

  // Converts whole seconds to 'm:ss' format. Returns '0:00' for invalid input.
  _formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  // Syncs scrubber position and elapsed/remaining time labels to current state.
  _updateProgress() {
    if (this.elements.scrubber) {
      this.elements.scrubber.value = this.state.currentIndex;
    }
    if (this.elements.timeElapsed) {
      this.elements.timeElapsed.textContent = this._formatTime(this.state.timeElapsed());
    }
    if (this.elements.timeRemaining) {
      this.elements.timeRemaining.textContent = '-' + this._formatTime(this.state.timeRemaining());
    }
  }

  _updatePlayButton() {
    if (this.elements.playBtn) {
      this.elements.playBtn.textContent = this.state.isPlaying ? '⏸' : '▶';
    }
  }

  _showContext() {
    if (!this.elements.context) return;
    this.elements.context.setAttribute('data-visible', 'true');

    const contentEl = this.elements.contextContent;
    if (!contentEl) return;

    while (contentEl.firstChild) {
      contentEl.removeChild(contentEl.firstChild);
    }

    const ctx = this.state.contextSentence();
    if (ctx.words.length === 0) return;

    for (let i = 0; i < ctx.words.length; i++) {
      if (i > 0) {
        contentEl.appendChild(document.createTextNode(' '));
      }

      const isHighlighted = ctx.highlightRange
        ? (i >= ctx.highlightRange.start && i <= ctx.highlightRange.end)
        : (i === ctx.highlightIndex);

      if (isHighlighted) {
        const highlight = document.createElement('span');
        highlight.className = 'sr-context-highlight';
        highlight.textContent = ctx.words[i];
        contentEl.appendChild(highlight);
      } else {
        contentEl.appendChild(document.createTextNode(ctx.words[i]));
      }
    }
  }

  _hideContext() {
    if (this.elements.context) {
      this.elements.context.setAttribute('data-visible', 'false');
    }
  }

  async _maybeShowTip() {
    try {
      const result = await browser.storage.sync.get({ sr_chunkSizeTipSeen: false });
      if (result.sr_chunkSizeTipSeen) return;
      if (this.elements.tipBanner) {
        this.elements.tipBanner.setAttribute('data-visible', 'true');
      }
    } catch (e) {
      console.warn('[SpeedReader] Tip check failed:', e.message || e);
    }
  }

  _dismissTip() {
    if (this.elements.tipBanner) {
      this.elements.tipBanner.setAttribute('data-visible', 'false');
    }
    browser.storage.sync.set({ sr_chunkSizeTipSeen: true }).catch((e) => {
      console.warn('[SpeedReader] Failed to persist tip dismissal:', e.message || e);
    });
  }

  _showPageToast(message) {
    const toast = document.createElement('div');
    toast.style.cssText = [
      'position:fixed',
      'bottom:80px',
      'left:50%',
      'transform:translateX(-50%)',
      'background:#333',
      'color:#fff',
      'padding:12px 20px',
      'border-radius:10px',
      'font-size:14px',
      'z-index:2147483647',
      'font-family:-apple-system,system-ui,sans-serif',
    ].join(';');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 3000);
  }

  _createDOM() {
    this.host = document.createElement('speed-reader-overlay');
    this.shadow = this.host.attachShadow({ mode: 'closed' });

    // Set paper and font attributes. Paper is always explicit (no 'system' state).
    this.host.setAttribute('data-paper', validatePaper(this.settings.paper));
    this._syncHostAttr('data-font', this.settings.font);
    // Alignment bypasses _syncHostAttr — see comment in updateSettings().
    this.host.setAttribute('data-alignment', validateAlignment(this.settings.alignment));

    // Link stylesheet
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = browser.runtime.getURL('overlay.css');
    link.onerror = () => {
      console.error('[SpeedReader] Failed to load overlay stylesheet');
      this._showPageToast('Speed Reader styles failed to load. Try reloading the page.');
    };
    this.shadow.appendChild(link);

    // Override word size if custom
    if (this.settings.fontSize && this.settings.fontSize !== FONT_SIZE_DEFAULT) {
      this._syncFontSizeOverride(this.settings.fontSize);
    }

    // Backdrop
    const backdrop = document.createElement('div');
    backdrop.className = 'sr-backdrop';
    this.elements.backdrop = backdrop;

    // Card
    const card = document.createElement('div');
    card.className = 'sr-card';
    this.elements.card = card;

    // Header
    const header = document.createElement('div');
    header.className = 'sr-header';

    const titleEl = document.createElement('div');
    titleEl.className = 'sr-title';
    titleEl.textContent = this.title;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'sr-close';
    closeBtn.setAttribute('aria-label', 'Close reader');
    closeBtn.textContent = '✕';
    this.elements.closeBtn = closeBtn;

    header.appendChild(titleEl);
    header.appendChild(closeBtn);

    // Word area
    const wordArea = document.createElement('div');
    wordArea.className = 'sr-word-area';
    wordArea.setAttribute('role', 'status');
    wordArea.setAttribute('aria-live', 'polite');
    this.elements.wordArea = wordArea;

    const wordContainer = document.createElement('div');
    wordContainer.className = 'sr-word';

    const wordBefore = document.createElement('span');
    wordBefore.className = 'sr-word-before';
    this.elements.wordBefore = wordBefore;

    const wordFocus = document.createElement('span');
    wordFocus.className = 'sr-word-focus';
    this.elements.wordFocus = wordFocus;

    const wordAfter = document.createElement('span');
    wordAfter.className = 'sr-word-after';
    this.elements.wordAfter = wordAfter;

    const chunkText = document.createElement('span');
    chunkText.className = 'sr-chunk-text';
    chunkText.style.display = 'none';
    this.elements.chunkText = chunkText;

    wordContainer.appendChild(wordBefore);
    wordContainer.appendChild(wordFocus);
    wordContainer.appendChild(wordAfter);
    wordContainer.appendChild(chunkText);
    this.elements.wordContainer = wordContainer;

    wordArea.appendChild(wordContainer);

    // Context preview
    const context = document.createElement('div');
    context.className = 'sr-context';
    context.setAttribute('data-visible', 'false');
    this.elements.context = context;

    const contextLabel = document.createElement('span');
    contextLabel.className = 'sr-context-label';
    contextLabel.textContent = '▸ Paused — context:';

    const contextContent = document.createElement('div');
    this.elements.contextContent = contextContent;

    context.appendChild(contextLabel);
    context.appendChild(contextContent);

    // Tip banner (shown once)
    const tipBanner = document.createElement('div');
    tipBanner.className = 'sr-tip-banner';
    tipBanner.setAttribute('data-visible', 'false');

    const tipText = document.createElement('span');
    tipText.textContent = 'Tip: Try reading 2\u20133 words at a time. Change \u201CWords per flash\u201D in Settings.';

    const tipDismiss = document.createElement('button');
    tipDismiss.className = 'sr-tip-dismiss';
    tipDismiss.textContent = 'Got it';
    tipDismiss.setAttribute('aria-label', 'Dismiss tip');

    tipBanner.appendChild(tipText);
    tipBanner.appendChild(tipDismiss);
    this.elements.tipBanner = tipBanner;
    this.elements.tipDismiss = tipDismiss;

    // Controls
    const controls = document.createElement('div');
    controls.className = 'sr-controls';

    // Prev button group
    const prevGroup = document.createElement('div');
    prevGroup.className = 'sr-control-group';
    const prevBtn = document.createElement('button');
    prevBtn.className = 'sr-btn';
    prevBtn.textContent = '⏮';
    prevBtn.setAttribute('aria-label', 'Previous sentence');
    this.elements.prevBtn = prevBtn;
    const prevHint = document.createElement('div');
    prevHint.className = 'sr-shortcut-hint';
    prevHint.textContent = '← key';
    prevGroup.appendChild(prevBtn);
    prevGroup.appendChild(prevHint);

    // Play button group
    const playGroup = document.createElement('div');
    playGroup.className = 'sr-control-group';
    const playBtn = document.createElement('button');
    playBtn.className = 'sr-btn-play';
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-label', 'Play or pause');
    this.elements.playBtn = playBtn;
    const playHint = document.createElement('div');
    playHint.className = 'sr-shortcut-hint';
    playHint.textContent = 'space';
    playGroup.appendChild(playBtn);
    playGroup.appendChild(playHint);

    // Next button group
    const nextGroup = document.createElement('div');
    nextGroup.className = 'sr-control-group';
    const nextBtn = document.createElement('button');
    nextBtn.className = 'sr-btn';
    nextBtn.textContent = '⏭';
    nextBtn.setAttribute('aria-label', 'Next sentence');
    this.elements.nextBtn = nextBtn;
    const nextHint = document.createElement('div');
    nextHint.className = 'sr-shortcut-hint';
    nextHint.textContent = '→ key';
    nextGroup.appendChild(nextBtn);
    nextGroup.appendChild(nextHint);

    controls.appendChild(prevGroup);
    controls.appendChild(playGroup);
    controls.appendChild(nextGroup);

    // Slider area
    const sliderArea = document.createElement('div');
    sliderArea.className = 'sr-slider-area';

    const sliderLabels = document.createElement('div');
    sliderLabels.className = 'sr-slider-labels';

    const wpmLabel = document.createElement('span');
    wpmLabel.textContent = this.state.wpm + ' wpm';
    this.elements.wpmLabel = wpmLabel;

    const speedLabel = document.createElement('span');
    speedLabel.textContent = 'Speed';

    sliderLabels.appendChild(wpmLabel);
    sliderLabels.appendChild(speedLabel);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'sr-slider';
    slider.min = '100';
    slider.max = '600';
    slider.value = this.state.wpm;
    slider.setAttribute('aria-label', 'Words per minute');
    this.elements.slider = slider;

    sliderArea.appendChild(sliderLabels);
    sliderArea.appendChild(slider);

    // Font size stepper area
    const fontSizeArea = document.createElement('div');
    fontSizeArea.className = 'sr-font-size-area';

    const fontSizeRow = document.createElement('div');
    fontSizeRow.className = 'sr-font-size-row';

    const fontSizeLabel = document.createElement('span');
    fontSizeLabel.className = 'sr-font-size-label';
    fontSizeLabel.textContent = 'Text Size';

    const fontSizeControls = document.createElement('div');
    fontSizeControls.className = 'sr-font-size-controls';

    const fontSizeDown = document.createElement('button');
    fontSizeDown.className = 'sr-font-size-btn';
    fontSizeDown.textContent = 'A\u2212';
    fontSizeDown.setAttribute('aria-label', 'Decrease text size');
    this.elements.fontSizeDown = fontSizeDown;

    const fontSizeValue = document.createElement('span');
    fontSizeValue.className = 'sr-font-size-value';
    fontSizeValue.textContent = (this.settings.fontSize || FONT_SIZE_DEFAULT) + 'px';
    fontSizeValue.setAttribute('aria-live', 'polite');
    this.elements.fontSizeValue = fontSizeValue;

    const fontSizeUp = document.createElement('button');
    fontSizeUp.className = 'sr-font-size-btn';
    fontSizeUp.textContent = 'A+';
    fontSizeUp.setAttribute('aria-label', 'Increase text size');
    this.elements.fontSizeUp = fontSizeUp;

    fontSizeControls.appendChild(fontSizeDown);
    fontSizeControls.appendChild(fontSizeValue);
    fontSizeControls.appendChild(fontSizeUp);

    fontSizeRow.appendChild(fontSizeLabel);
    fontSizeRow.appendChild(fontSizeControls);
    fontSizeArea.appendChild(fontSizeRow);

    // Scrubber area
    const scrubberArea = document.createElement('div');
    scrubberArea.className = 'sr-scrubber-area';

    const scrubberLabels = document.createElement('div');
    scrubberLabels.className = 'sr-scrubber-labels';

    const timeElapsed = document.createElement('span');
    timeElapsed.textContent = '0:00';
    this.elements.timeElapsed = timeElapsed;

    const timeRemaining = document.createElement('span');
    timeRemaining.textContent = '-' + this._formatTime(this.state.timeRemaining());
    this.elements.timeRemaining = timeRemaining;

    scrubberLabels.appendChild(timeElapsed);
    scrubberLabels.appendChild(timeRemaining);

    const scrubber = document.createElement('input');
    scrubber.type = 'range';
    scrubber.className = 'sr-scrubber';
    scrubber.min = '0';
    scrubber.max = String(Math.max(0, this.state.words.length - 1));
    scrubber.value = '0';
    scrubber.setAttribute('aria-label', 'Reading position');
    this.elements.scrubber = scrubber;

    scrubberArea.appendChild(scrubberLabels);
    scrubberArea.appendChild(scrubber);

    // Assemble card
    card.appendChild(header);
    card.appendChild(wordArea);
    card.appendChild(context);
    card.appendChild(tipBanner);
    card.appendChild(controls);
    card.appendChild(sliderArea);
    card.appendChild(fontSizeArea);
    card.appendChild(scrubberArea);

    backdrop.appendChild(card);
    this.shadow.appendChild(backdrop);

    document.body.appendChild(this.host);
  }

  _bindEvents() {
    this.elements.closeBtn.addEventListener('click', () => {
      this.close();
    });

    this.elements.wordArea.addEventListener('click', () => {
      this.togglePlayPause();
    });

    this.elements.playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.togglePlayPause();
    });

    this.elements.prevBtn.addEventListener('click', () => {
      this.prevSentence();
    });

    this.elements.nextBtn.addEventListener('click', () => {
      this.nextSentence();
    });

    this.elements.slider.addEventListener('input', () => {
      const value = parseInt(this.elements.slider.value, 10);
      this.state.wpm = clampWpm(value);
      this.elements.wpmLabel.textContent = this.state.wpm + ' wpm';
    });

    this.elements.fontSizeDown.addEventListener('click', () => {
      this.adjustFontSize(-FONT_SIZE_STEP);
    });

    this.elements.fontSizeUp.addEventListener('click', () => {
      this.adjustFontSize(FONT_SIZE_STEP);
    });

    this.elements.scrubber.addEventListener('mousedown', () => {
      this._scrubFromIndex = this.state.currentIndex;
      if (this.state.isPlaying) {
        this.pause();
      }
    });

    this.elements.scrubber.addEventListener('touchstart', () => {
      this._scrubFromIndex = this.state.currentIndex;
      if (this.state.isPlaying) {
        this.pause();
      }
    }, { passive: true });

    this.elements.scrubber.addEventListener('input', () => {
      if (this.timerId !== null) { this.pause(); }
      const index = parseInt(this.elements.scrubber.value, 10);
      if (isNaN(index)) return;
      this.state.seekTo(index);
      this._renderWord();
      this._updateProgress();
      this._showContext();
    });

    this.elements.scrubber.addEventListener('change', () => {
      const toIndex = this.state.currentIndex;
      const fromIndex = this._scrubFromIndex !== undefined ? this._scrubFromIndex : toIndex;
      this._scrubFromIndex = undefined;
      if (!Number.isFinite(fromIndex) || !Number.isFinite(toIndex)) return;
      if (fromIndex !== toIndex) {
        browser.runtime.sendMessage({
          action: 'analytics-event',
          event: 'scrub',
          data: {
            direction: toIndex < fromIndex ? 'backward' : 'forward',
            distance: Math.abs(toIndex - fromIndex),
            fromIndex: fromIndex,
            toIndex: toIndex,
            totalWords: this.state.words.length,
          },
        }).catch(function(err) {
          const msg = err.message || String(err);
          if (msg.includes('Receiving end does not exist') || msg.includes('Extension context invalidated')) {
            console.log('[SpeedReader] analytics skipped: background worker not available');
          } else {
            console.error('[SpeedReader] Failed to send scrub analytics:', msg);
          }
        });
      }
    });

    this.elements.backdrop.addEventListener('click', (e) => {
      if (e.target === this.elements.backdrop) {
        this.close();
      }
    });

    if (this.elements.tipDismiss) {
      this.elements.tipDismiss.addEventListener('click', (e) => {
        e.stopPropagation();
        this._dismissTip();
      });
    }

    this._boundKeyHandler = (e) => {
      switch (e.key) {
        case ' ':
          e.preventDefault();
          this.togglePlayPause();
          break;
        case 'Escape':
          e.preventDefault();
          this.close();
          break;
        case 'ArrowLeft':
          if (e.target === this.elements.scrubber) break;
          e.preventDefault();
          this.prevSentence();
          break;
        case 'ArrowRight':
          if (e.target === this.elements.scrubber) break;
          e.preventDefault();
          this.nextSentence();
          break;
        case 'ArrowUp':
          e.preventDefault();
          this.adjustWpm(25);
          break;
        case 'ArrowDown':
          e.preventDefault();
          this.adjustWpm(-25);
          break;
      }
    };
    document.addEventListener('keydown', this._boundKeyHandler);
  }
}
