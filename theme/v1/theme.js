/*!
 * Chameleon v1 — theme loader
 * https://github.com/churin1116/html-chameleon
 * MIT License
 *
 * Loads any persisted theme from localStorage, falls back to the page's
 * declared data-theme, then to plain light. Listens for cross-tab +
 * extension updates, and exposes window.Chameleon for runtime control.
 * OS dark mode is honoured only when explicitly opted into via the
 * 'system' mode — it is never the default.
 *
 * Place in <head> WITHOUT `defer` to avoid FOUC:
 *   <script src="https://churin1116.github.io/html-chameleon/v1/theme.js"></script>
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'chameleon-theme';
  var BUILTIN_THEMES = [
    'light', 'dark', 'sunset', 'forest', 'midnight',
    'ocean', 'rose', 'slate', 'lavender', 'mint', 'claude',
    'graphite', 'nocturne'
  ];
  // 'system' is a meta-mode: it resolves to light/dark via prefers-color-scheme
  // at apply-time. 'custom' is a meta-mode for user-defined palettes — the
  // extension resolves a palette id into the actual variable overrides before
  // dispatch, so theme.js just sees `{ mode: 'custom', custom: {...} }`.
  // Neither has a CSS block of its own.
  var VALID_MODES = BUILTIN_THEMES.concat(['system', 'custom']);
  // Style is the orthogonal axis (fonts, radius, shadows). Independent of mode.
  var VALID_STYLES = ['default', 'editorial', 'mono'];

  function resolveMode(mode) {
    if (mode === 'system') {
      return (window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    return mode;
  }

  function applyTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    var root = document.documentElement;

    if (theme.mode === 'custom') {
      // No CSS block backs 'custom'; the inline custom: {...} overrides win
      // anyway. Setting the attribute lets devtools / debugging show "custom".
      root.setAttribute('data-theme', 'custom');
    } else if (theme.mode && VALID_MODES.indexOf(theme.mode) !== -1) {
      var actualMode = resolveMode(theme.mode);
      if (BUILTIN_THEMES.indexOf(actualMode) !== -1) {
        root.setAttribute('data-theme', actualMode);
      }
    }

    if (theme.style && VALID_STYLES.indexOf(theme.style) !== -1) {
      root.setAttribute('data-style', theme.style);
    }

    // Clear previous custom-variable overrides before applying new ones.
    var prevKeys = root.dataset.chameleonCustom;
    if (prevKeys) {
      prevKeys.split(',').forEach(function (k) {
        root.style.removeProperty('--' + k);
      });
      delete root.dataset.chameleonCustom;
    }

    if (theme.custom && typeof theme.custom === 'object') {
      var keys = Object.keys(theme.custom);
      keys.forEach(function (k) {
        var v = theme.custom[k];
        if (typeof v === 'string') root.style.setProperty('--' + k, v);
      });
      if (keys.length) root.dataset.chameleonCustom = keys.join(',');
    }
  }

  function readStored() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) { /* corrupt or unavailable */ }
    return null;
  }

  // The default theme is the page's expressed intent, falling back to plain
  // light. Authors hint via <html data-theme="..." data-style="..."> — these
  // win over the fallback but lose to any stored user choice. Once the reader
  // picks a theme via the extension, that choice becomes sticky across all
  // Chameleon pages and the page-declared defaults stop mattering.
  function defaultTheme() {
    var root = document.documentElement;
    var theme = {};

    var pageMode = root.getAttribute('data-theme');
    if (pageMode && VALID_MODES.indexOf(pageMode) !== -1) {
      theme.mode = pageMode;
    } else {
      // Default to plain light rather than the meta-mode 'system'. A page that
      // declares no data-theme should not flip to dark just because the reader's
      // OS is dark: authored documents are written and proofed against a light
      // ground, and an unrequested dark render is the more surprising outcome.
      // Readers who want OS lockstep can still pick "System" in the extension —
      // that stored choice wins over this fallback.
      theme.mode = 'light';
    }

    var pageStyle = root.getAttribute('data-style');
    if (pageStyle && VALID_STYLES.indexOf(pageStyle) !== -1) {
      theme.style = pageStyle;
    }

    return theme;
  }

  function setTheme(theme) {
    applyTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch (e) { /* storage unavailable */ }
  }

  // Mark the document as Chameleon-aware so the Chrome extension can detect us
  // even if the author forgot the <meta name="chameleon"> tag.
  try { document.documentElement.setAttribute('data-chameleon', 'v1'); } catch (e) {}

  // Apply ASAP — runs synchronously on script eval to prevent FOUC.
  applyTheme(readStored() || defaultTheme());

  // Cross-tab + extension sync.
  window.addEventListener('storage', function (e) {
    if (e.key !== STORAGE_KEY) return;
    try {
      applyTheme(e.newValue ? JSON.parse(e.newValue) : defaultTheme());
    } catch (err) { /* ignore */ }
  });

  // Follow OS preference for two cases:
  //   1) user is on 'system' mode → re-resolve light/dark when OS flips
  //   2) user has no stored preference → follow OS as the default
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var listener = function (ev) {
      var stored = readStored();
      if (stored && stored.mode === 'system') {
        applyTheme(stored);
      } else if (!stored) {
        applyTheme(defaultTheme());
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', listener);
    else if (mq.addListener) mq.addListener(listener);
  }

  // Convenience helpers that merge with stored state instead of replacing
  // (so changing mode preserves style and vice versa).
  function setMode(mode) {
    var current = readStored() || defaultTheme();
    current.mode = mode;
    setTheme(current);
  }
  function setStyle(style) {
    var current = readStored() || defaultTheme();
    current.style = style;
    setTheme(current);
  }

  // --- Persistent tabs (opt-in) ---------------------------------------------
  // Opt in with <div class="tabs" data-persist="<key>">. Restores the reader's
  // last selected tab from localStorage (scoped per pathname + key) and saves on
  // change, so the choice survives reloads + navigation — no per-page script.
  // The CSS guard (html[data-chameleon] .tabs[data-persist]:not([data-ch-ready]))
  // hides panels until we mark the group ready, preventing a default-tab flash.
  var TAB_KEY_PREFIX = 'chameleon-tab:';
  function tabStorageKey(group) {
    var path = (window.location && window.location.pathname) || '/';
    return TAB_KEY_PREFIX + path + ':' + group;
  }
  function initPersistentTabs(scope) {
    var root = scope || document;
    var groups = root.querySelectorAll('.tabs[data-persist]');
    Array.prototype.forEach.call(groups, function (g) {
      if (g.__chTabsBound) return;
      g.__chTabsBound = true;
      var group = g.getAttribute('data-persist') || 'tabs';
      var key = tabStorageKey(group);
      var radios = [];
      Array.prototype.forEach.call(g.children, function (c) {
        if (c.tagName === 'INPUT' && c.type === 'radio') radios.push(c);
      });
      if (radios.length) {
        try {
          var saved = parseInt(localStorage.getItem(key), 10);
          if (!isNaN(saved) && saved >= 0 && saved < radios.length) {
            radios[saved].checked = true;
          }
        } catch (e) { /* storage unavailable */ }
        radios.forEach(function (r, i) {
          r.addEventListener('change', function () {
            if (r.checked) {
              try { localStorage.setItem(key, String(i)); } catch (e) {}
            }
          });
        });
      }
      g.setAttribute('data-ch-ready', '');  // drops the FOUC guard
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initPersistentTabs(); });
  } else {
    initPersistentTabs();
  }

  // --- Copy boxes (opt-in) --------------------------------------------------
  // Opt in with <div class="copybox">…</div> around text the reader pastes
  // somewhere else (an application form, a registry, an email). Every box that
  // has no .copy-btn of its own gets one, and the button copies the box as
  // plain text laid out the way the page reads:
  //   - a blank line between paragraphs; one newline after a heading (h1–h6,
  //     dt, summary, .lead-line, or a line that is only 【…】) and between list
  //     lines (li, .li, or a line starting with ・ • ◦ or ①–⑳), including the
  //     paragraph that introduces the list; an empty <p></p> keeps a blank line
  //   - list items carry the marker the page shows (・ on a Japanese page, "- "
  //     elsewhere, "1. " in an ol; none when the list hides its markers); table
  //     rows become "a | b", one row per line
  //   - data-copy-mode="lines" on the box: one newline everywhere, and a blank
  //     line only for each empty <p></p> (for Word, spreadsheet cells, slides)
  // A line break in the HTML source becomes nothing next to CJK text (no stray
  // space inside a Japanese sentence) and one space between Latin words; under
  // white-space: pre-wrap (and the other preserving values) it stays a line
  // break, and a <br> at the end of a source line counts once with it.
  // .no-copy, [hidden], form controls and the button itself are left
  // out. innerText is not used: it puts a blank line between every two <p>, so
  // also right after a heading line and between list lines, and a detached
  // clone returns the raw source.
  var COPY_BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|CAPTION|DD|DETAILS|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HGROUP|LEGEND|LI|MAIN|NAV|OL|P|PRE|SECTION|SUMMARY|TABLE|TBODY|TFOOT|THEAD|TR|UL)$/;
  var COPY_HEAD = /^(H[1-6]|DT|SUMMARY|LEGEND|CAPTION)$/;
  var COPY_IGNORED = /^(BUTTON|INPUT|NOSCRIPT|SCRIPT|SELECT|STYLE|SVG|TEMPLATE|TEXTAREA)$/i;
  var CJK = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  var HEAD_LINE = /^\u3010[^\u3011\n]*\u3011$/;
  var LIST_LINE = /^([\u30fb\u2022\u25e6]|[\u2460-\u2473])/;
  var KEEPS_BREAKS = /^(pre|pre-wrap|pre-line|break-spaces)$/;
  var SOURCE_BREAK = /\u0002+/g;  // a source line break, resolved once the block is joined
  // A <br> is \u0003 until then, so a source line break right after it can be told apart.
  var COPY_ICON =
    '<svg class="ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="9" width="11" height="11" rx="2"></rect>' +
    '<path d="M5 15V5a2 2 0 0 1 2-2h10"></path></svg>' +
    '<svg class="ic-done" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20 6 9 17l-5-5"></path></svg>';

  function copySkipped(n) {
    return COPY_IGNORED.test(n.tagName) || n.hidden === true ||
      !!(n.classList && (n.classList.contains('copy-btn') || n.classList.contains('no-copy')));
  }

  function keepsBreaks(el) {
    return !!(el && el.nodeType === 1 && window.getComputedStyle &&
      KEEPS_BREAKS.test(window.getComputedStyle(el).whiteSpace));
  }

  function copyInline(n, pre) {
    if (n.nodeType === 3) {
      return pre ? n.nodeValue.replace(/\r\n?/g, '\n') : n.nodeValue.replace(/[ \t\r]*\n[ \t\r\n]*/g, '\u0002');
    }
    if (n.nodeType !== 1 || copySkipped(n)) return '';
    if (n.tagName === 'BR') return '\u0003';
    var inner = keepsBreaks(n), out = '';
    for (var c = n.firstChild; c; c = c.nextSibling) out += copyInline(c, inner);
    return out;
  }

  // Trims ASCII spaces only, so an ideographic-space indent (U+3000) survives.
  function copyClean(s) {
    return s.replace(/\u0003[ \t]*\n/g, '\n').replace(SOURCE_BREAK, function (m, off, str) {
      return (CJK.test(str.charAt(off - 1)) || CJK.test(str.charAt(off + m.length))) ? '' : ' ';
    }).replace(/\u0003/g, '\n')
      .replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n')
      .replace(/^[ \n]+|[ \n]+$/g, '');
  }

  function copyKind(text) {
    if (HEAD_LINE.test(text)) return 'head';
    if (LIST_LINE.test(text)) return 'li';
    return 'p';
  }

  // The marker the page shows: ・ (ja) or "- " for ul, the number for ol.
  function listMarker(li) {
    var cs = window.getComputedStyle ? window.getComputedStyle(li) : null;
    if (!cs || cs.display !== 'list-item' || cs.listStyleType === 'none') return '';
    var list = li.parentNode;
    if (list && list.tagName === 'OL') {
      var n = list.start || 1;
      for (var s = li.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === 'LI') n++;
      return n + '. ';
    }
    return (document.documentElement.lang || '').toLowerCase().indexOf('ja') === 0 ? '\u30fb' : '- ';
  }

  // Flattens node into blocks of { kind: head | li | p | row | blank, text }.
  // kind is the kind of the loose text directly inside node (null: by its text).
  function collectCopyBlocks(node, blocks, kind) {
    var buf = '', pre = keepsBreaks(node);
    function flush() {
      var t = copyClean(buf);
      buf = '';
      if (t) blocks.push({ kind: kind || copyKind(t), text: t });
    }
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && copySkipped(c)) continue;
      if (c.nodeType !== 1 || !COPY_BLOCK.test(c.tagName)) { buf += copyInline(c, pre); continue; }
      flush();
      var start = blocks.length;
      if (c.tagName === 'TR') {
        var cells = [];
        for (var d = c.firstChild; d; d = d.nextSibling) {
          if (d.nodeType !== 1 || copySkipped(d)) continue;
          var inCell = [];
          collectCopyBlocks(d, inCell, 'p');
          cells.push(copyClean(inCell.map(function (b) { return b.text || ''; }).join('\u0002').replace(/\n+/g, '\u0002')));
        }
        blocks.push({ kind: 'row', text: cells.join(' | ') });
        continue;
      }
      if (c.tagName === 'PRE') {
        var code = c.textContent.replace(/\r\n?/g, '\n').replace(/^\n/, '').replace(/\n+$/, '');
        if (code) blocks.push({ kind: 'p', text: code });
        continue;
      }
      var own = (COPY_HEAD.test(c.tagName) || c.classList.contains('lead-line')) ? 'head'
        : (c.tagName === 'LI' || c.classList.contains('li') || kind === 'li') ? 'li' : null;
      collectCopyBlocks(c, blocks, own);
      if (c.tagName === 'LI' && blocks.length > start && !LIST_LINE.test(blocks[start].text)) {
        blocks[start].text = listMarker(c) + blocks[start].text;
      }
      if (c.tagName === 'P' && blocks.length === start) blocks.push({ kind: 'blank' });
    }
    flush();
  }

  function copySeparator(prev, cur) {
    if (prev.kind === 'head') return '\n';
    if (cur.kind === 'li' && (prev.kind === 'li' || prev.kind === 'p')) return '\n';
    if (cur.kind === 'row' && prev.kind === 'row') return '\n';
    return '\n\n';
  }

  // The plain text a copy button puts on the clipboard. mode 'lines' (or
  // data-copy-mode="lines" on el) is the one-newline layout above.
  function copyText(el, mode) {
    if (!el) return '';
    var lines = (mode || (el.getAttribute && el.getAttribute('data-copy-mode'))) === 'lines';
    var blocks = [], out = '', prev = null, blanks = 0;
    collectCopyBlocks(el, blocks, null);
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.kind === 'blank') { if (prev) blanks++; continue; }
      if (prev) {
        if (blanks) out += lines ? new Array(blanks + 2).join('\n') : '\n\n';
        else out += lines ? '\n' : copySeparator(prev, b);
      }
      out += b.text;
      prev = b;
      blanks = 0;
    }
    return out;
  }

  // Resolves once the text is on the clipboard. A page opened from file:// may
  // refuse the async clipboard, so it falls back to a hidden textarea.
  function copyToClipboard(text) {
    function viaTextarea() {
      return new Promise(function (resolve, reject) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error('copy failed'));
      });
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(viaTextarea);
    }
    return viaTextarea();
  }

  function copyLabels() {
    var ja = (document.documentElement.lang || '').toLowerCase().indexOf('ja') === 0;
    return ja
      ? { idle: 'この欄をプレーンテキストでコピー', done: 'コピーしました', fail: 'コピーできませんでした。手動で選択してください' }
      : { idle: 'Copy as plain text', done: 'Copied', fail: 'Could not copy. Select the text by hand.' };
  }

  function initCopyBoxes(scope) {
    var root = scope || document;
    var boxes = root.querySelectorAll('.copybox');
    var label = copyLabels();
    Array.prototype.forEach.call(boxes, function (box) {
      // A box that already has a .copy-btn is wired by the page's own script.
      if (box.__chCopyBound || box.querySelector('.copy-btn')) return;
      box.__chCopyBound = true;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copy-btn';
      btn.innerHTML = COPY_ICON;
      btn.title = label.idle;
      btn.setAttribute('aria-label', label.idle);
      btn.addEventListener('click', function () {
        copyToClipboard(copyText(box)).then(function () {
          btn.classList.add('done');
          btn.title = label.done;
          setTimeout(function () {
            btn.classList.remove('done');
            btn.title = label.idle;
          }, 1400);
        }, function () {
          btn.title = label.fail;
        });
      });
      box.appendChild(btn);
    });
  }
  // After the page's own DOMContentLoaded handlers, so a page that wires its
  // own buttons gets there first and its boxes are left alone.
  function initCopyBoxesLater() { setTimeout(function () { initCopyBoxes(); }, 0); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCopyBoxesLater);
  } else {
    initCopyBoxesLater();
  }

  // Public API.
  window.Chameleon = {
    version: '1.6.0',
    presets: BUILTIN_THEMES.slice(),
    modes: VALID_MODES.slice(),
    styles: VALID_STYLES.slice(),
    setTheme: setTheme,
    setMode: setMode,
    setStyle: setStyle,
    getTheme: function () { return readStored() || defaultTheme(); },
    // Re-scan for persistent .tabs[data-persist] groups (e.g. after injecting
    // tab markup dynamically). Idempotent — already-bound groups are skipped.
    persistTabs: initPersistentTabs,
    // Copy boxes: re-scan after injecting .copybox markup (idempotent), read a
    // box's plain text (mode 'lines' for spreadsheet cells), or copy any text.
    copyBoxes: initCopyBoxes,
    copyText: copyText,
    copy: copyToClipboard,
    reset: function () {
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
      applyTheme(defaultTheme());
    }
  };

  // Bridge for the Chrome extension (and any other page-context caller).
  // The extension content script lives in an isolated world and cannot directly
  // touch window.Chameleon, but DOM events cross the world boundary cleanly —
  // and unlike inline <script> injection, they are not blocked by CSP.
  window.addEventListener('chameleon:apply-theme', function (e) {
    if (e && e.detail && typeof e.detail === 'object') {
      setTheme(e.detail);
    }
  });
})();
