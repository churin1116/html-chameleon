/*
 * Chameleon Chrome extension — Markdown viewer (ISOLATED world, top frame).
 *
 * Chrome shows a .md file as raw text in a <pre>. This script turns such a
 * page into a Chameleon page: the Markdown is rendered (marked, GFM) and
 * sanitised (DOMPurify) into <article class="prose-canvas">, the bundled
 * theme (theme-live.js) is inlined, and <meta name="chameleon"> is added —
 * so content.js detects the page as usual and the floating palette and the
 * TOC sidebar work the same as on an HTML page.
 *
 * Load order matters: this entry is listed before toc-sidebar.js /
 * content.js in manifest.json, so its DOMContentLoaded listener runs first
 * and the page already carries the detection signal when content.js looks.
 *
 * Skipped:
 *   - pages Chrome did not serve as text (an HTML page whose URL ends in .md)
 *   - Marp decks (`marp: true` in the front matter) — left to Marp Viewer
 *
 * There is no theme.js on these pages, so this script answers the
 * 'chameleon:apply-theme' event that content.js dispatches (same contract as
 * theme.js's applyTheme).
 */
(function () {
  'use strict';

  if (window.top !== window) return;
  if (!/^text\/(plain|markdown|x-markdown)$/i.test(document.contentType)) return;
  if (!/\.(md|markdown|mdown|mkd)$/i.test(decodeURIComponent(location.pathname))) return;

  const BUILTIN_THEMES = [
    'light', 'dark', 'sunset', 'forest', 'midnight',
    'ocean', 'rose', 'slate', 'lavender', 'mint', 'claude',
    'graphite', 'nocturne'
  ];
  const VALID_STYLES = ['default', 'editorial', 'mono'];
  const HIDE_ID = '__chameleon-md-hide';

  let rendered = false;
  let pendingTheme = null;

  // Hide the raw text until it is rendered (or handed back untouched).
  const hide = document.createElement('style');
  hide.id = HIDE_ID;
  hide.textContent = 'body > pre { visibility: hidden !important; }';
  document.documentElement.appendChild(hide);

  // ---------- Theme (mirror of theme.js applyTheme) ----------
  let systemMq = null;
  function onSystemChange() { if (pendingTheme) applyTheme(pendingTheme); }

  function applyTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    const root = document.documentElement;
    if (theme.mode === 'custom') {
      root.setAttribute('data-theme', 'custom');
    } else if (theme.mode === 'system') {
      if (!systemMq && window.matchMedia) {
        systemMq = window.matchMedia('(prefers-color-scheme: dark)');
        systemMq.addEventListener('change', onSystemChange);
      }
      root.setAttribute('data-theme', systemMq && systemMq.matches ? 'dark' : 'light');
    } else if (BUILTIN_THEMES.indexOf(theme.mode) !== -1) {
      root.setAttribute('data-theme', theme.mode);
    }
    if (VALID_STYLES.indexOf(theme.style) !== -1) {
      root.setAttribute('data-style', theme.style);
    }
    const prev = root.dataset.chameleonCustom;
    if (prev) {
      prev.split(',').forEach(function (k) { root.style.removeProperty('--' + k); });
      delete root.dataset.chameleonCustom;
    }
    if (theme.custom && typeof theme.custom === 'object') {
      const keys = Object.keys(theme.custom).filter(function (k) {
        return /^[a-z0-9-]+$/i.test(k) && typeof theme.custom[k] === 'string';
      });
      keys.forEach(function (k) { root.style.setProperty('--' + k, theme.custom[k]); });
      if (keys.length) root.dataset.chameleonCustom = keys.join(',');
    }
  }

  window.addEventListener('chameleon:apply-theme', function (e) {
    pendingTheme = e.detail;
    if (rendered) applyTheme(pendingTheme);
  });

  // ---------- Text recovery ----------
  // Without a charset (file://, most static servers) Chrome may decode a
  // UTF-8 file as windows-1252, turning Japanese into mojibake. The WHATWG
  // windows-1252 decoder maps every byte to exactly one code point, so the
  // original bytes can be rebuilt from the text and decoded again as UTF-8.
  const CP1252_HIGH = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
    0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
    0x017E: 0x9E, 0x0178: 0x9F
  };

  function recoverUtf8(text) {
    if (!/^(windows-1252|iso-8859-1|us-ascii)$/i.test(document.characterSet)) return text;
    if (!/[\u0080-ÿ]/.test(text)) return text; // pure ASCII: nothing to fix
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 0x100) bytes[i] = c;
      else if (CP1252_HIGH[c] !== undefined) bytes[i] = CP1252_HIGH[c];
      else return text; // not a windows-1252 decoding after all
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      return text; // genuinely Latin-1 content
    }
  }

  // ---------- Front matter ----------
  const FRONT_MATTER = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

  function splitFrontMatter(src) {
    const m = FRONT_MATTER.exec(src);
    if (!m) return { meta: null, body: src.replace(/^﻿/, '') };
    return { meta: m[1], body: src.slice(m[0].length) };
  }

  // ---------- Headings → ids (for #anchors and the TOC) ----------
  function slugify(text) {
    return text.trim().toLowerCase()
      .replace(/[\s　]+/g, '-')
      .replace(/[^\p{L}\p{N}_-]/gu, '')
      .replace(/-+/g, '-') || 'section';
  }

  function assignIds(root) {
    const used = new Set();
    root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(function (h) {
      if (h.id) { used.add(h.id); return; }
      const base = slugify(h.textContent);
      let id = base;
      for (let n = 1; used.has(id) || document.getElementById(id); n++) id = base + '-' + n;
      used.add(id);
      h.id = id;
    });
  }

  function fileTitle() {
    const parts = decodeURIComponent(location.pathname).split('/');
    return parts[parts.length - 1] || location.href;
  }

  // ---------- Emphasis next to Japanese punctuation ----------
  // CommonMark only lets ** / * open or close when the outside is whitespace
  // or punctuation if the inside is punctuation. Japanese has no spaces, so
  // 「…に**『私たち』**が…」 stays literal (』 inside, が outside). These two
  // inline extensions take over exactly those runs — content that starts or
  // ends with punctuation/symbol — and leave the rest to marked's own rules.
  const PUNCT = /[\p{P}\p{S}]/u;

  function cjkEmphasis(name, tag, re) {
    return {
      name: name,
      level: 'inline',
      start: function (src) { const i = src.indexOf('*'); return i < 0 ? undefined : i; },
      tokenizer: function (src) {
        const m = re.exec(src);
        if (!m) return undefined;
        const inner = m[1];
        if (!PUNCT.test(inner[0]) && !PUNCT.test(inner[inner.length - 1])) return undefined;
        return { type: name, raw: m[0], tokens: this.lexer.inlineTokens(inner) };
      },
      renderer: function (token) {
        return '<' + tag + '>' + this.parser.parseInline(token.tokens) + '</' + tag + '>';
      }
    };
  }

  // breaks: a single newline is a line break, not a space. Japanese prose
  // and dialogue (one line per speaker) never want lines joined; CommonMark /
  // GitHub's file view would merge them into one paragraph.
  function makeParser() {
    const md = new marked.Marked({ gfm: true, breaks: true, async: false });
    md.use({
      extensions: [
        cjkEmphasis('cjkStrong', 'strong', /^\*\*(?!\s)([\s\S]*?\S)\*\*(?!\*)/),
        cjkEmphasis('cjkEm', 'em', /^\*(?![\s*])([\s\S]*?[^\s\\*])\*(?!\*)/)
      ]
    });
    return md;
  }

  // ---------- Render ----------
  function giveBack() {
    const el = document.getElementById(HIDE_ID);
    if (el) el.remove();
  }

  // A file of one's own (file://, localhost) may style itself (<style>, style="");
  // a .md from anywhere else must not restyle the page (e.g. cover the palette).
  const TRUSTED_ORIGIN = location.protocol === 'file:' ||
    /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ||
    /\.localhost$/.test(location.hostname);

  function renderMarkdown() {
    const pre = document.body && document.body.querySelector(':scope > pre');
    const raw = pre ? pre.textContent : (document.body ? document.body.textContent : '');
    if (typeof marked === 'undefined' || typeof DOMPurify === 'undefined') { giveBack(); return; }

    const src = recoverUtf8(raw);
    const fm = splitFrontMatter(src);
    if (fm.meta && /^\s*marp\s*:\s*true\s*$/m.test(fm.meta)) { giveBack(); return; }

    const html = makeParser().parse(fm.body);
    const clean = DOMPurify.sanitize(html, TRUSTED_ORIGIN ? {} : { FORBID_TAGS: ['style'], FORBID_ATTR: ['style'] });

    const live = self.__chameleonLive || {};
    const head = document.createElement('head');
    head.innerHTML =
      '<meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="chameleon" content="^1">' +
      '<meta name="chameleon-source" content="markdown">' +
      '<title></title>' +
      '<style data-chameleon-theme></style>' +
      '<style data-chameleon-md></style>';
    head.querySelector('meta[name="chameleon"]').setAttribute('data-baked', live.version || '');
    head.querySelector('style[data-chameleon-theme]').textContent = live.css || '';
    head.querySelector('style[data-chameleon-md]').textContent = [
      'body { margin: 0; }',
      '.prose-canvas > :first-child { margin-top: 0; }',
      '.prose-canvas li > p { margin: 0.25em 0; }',
      '.prose-canvas li:has(> input[type="checkbox"]) { list-style: none; }',
      '.prose-canvas li > input[type="checkbox"] { margin: 0 0.5em 0 -1.4em; vertical-align: middle; }',
      '.prose-canvas details.md-front-matter { margin: 0 0 2em; font-size: 0.85em; color: var(--text-muted); }',
      '.prose-canvas details.md-front-matter pre { margin: 0.5em 0 0; }'
    ].join('\n');

    const body = document.createElement('body');
    const article = document.createElement('article');
    article.className = 'prose-canvas';
    if (fm.meta) {
      const details = document.createElement('details');
      details.className = 'md-front-matter';
      const summary = document.createElement('summary');
      summary.textContent = 'Front matter';
      const fmPre = document.createElement('pre');
      fmPre.textContent = fm.meta;
      details.append(summary, fmPre);
      article.appendChild(details);
    }
    const content = document.createElement('div');
    content.innerHTML = clean;
    while (content.firstChild) article.appendChild(content.firstChild);
    body.appendChild(article);

    const root = document.documentElement;
    root.replaceChildren(head, body);
    // Japanese text needs lang="ja" for the right CJK glyphs and line breaks.
    if (!root.hasAttribute('lang') && /[぀-ヿ一-鿿]/.test(fm.body)) {
      root.setAttribute('lang', 'ja');
    }
    root.setAttribute('data-chameleon', 'v1');
    if (!root.hasAttribute('data-theme')) root.setAttribute('data-theme', 'light');
    if (!root.hasAttribute('data-style')) root.setAttribute('data-style', 'default');

    assignIds(article);
    const h1 = article.querySelector('h1');
    document.title = (h1 && h1.textContent.trim()) || fileTitle();

    rendered = true;
    if (pendingTheme) applyTheme(pendingTheme);

    if (location.hash) {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView();
    }
  }

  // Any failure before the page is swapped leaves the raw text hidden by the
  // <style> above — show it again rather than a blank page.
  function render() {
    try {
      renderMarkdown();
    } catch (e) {
      giveBack();
      console.warn('[Chameleon] Markdown rendering failed; showing the raw text.', e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render, { once: true });
  } else {
    render();
  }
})();
