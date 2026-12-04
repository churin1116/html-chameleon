# Generate mode — prompt template

When the user asks for a new themable HTML artifact, produce a single self-contained file
that uses the Chameleon contract.

## Required structure

```html
<!DOCTYPE html>
<html lang="<lang>" data-theme="light" data-style="default">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="chameleon" content="^1" data-baked="<version>">
  <!-- Optional: <meta name="chameleon-project" content="<my-project>"> -->
  <title><title></title>
  <style data-chameleon-theme>/* theme/v1/theme.css, inlined verbatim */</style>
  <script data-chameleon-theme>/* theme/v1/theme.js, inlined (see § Baking below) */</script>
  <style>
    /* Layout / spacing / typography ONLY — no colors here */
  </style>
</head>
<body class="bg-canvas">
  <!-- Use Chameleon utility classes -->
</body>
</html>
```

## Baking the theme (inline, never link)

The theme is **baked (inlined) into the file**, not referenced from the hosted
copy — the file must render offline, via `file://`, and identically forever.
The one network fetch left is the default sans (Zen Kaku Gothic New, imported
from Google Fonts by `theme.css`); offline it falls back to the system sans.

1. Locate the repo root. This skill is the `skill/` directory of an
   html-chameleon clone (usually symlinked into `~/.claude/skills/chameleon`),
   so resolve `<root>` from the skill's base directory — git follows the
   symlink: `git -C "<skill base directory>" rev-parse --show-toplevel`.
   If that fails, or `<root>/theme/v1/theme.css` doesn't exist (the skill was
   copied into some other git repo), the skill is detached from its repo: stop
   and tell the user to clone <https://github.com/churin1116/html-chameleon>
   and symlink its `skill/` instead (README § Use the Skill). Never fall back
   to the hosted copy.
2. Read `<root>/theme/v1/theme.css` and `<root>/theme/v1/theme.js` and paste
   them verbatim into the `<style data-chameleon-theme>` /
   `<script data-chameleon-theme>` blocks. Nothing else goes in those blocks —
   re-baking replaces them whole; page CSS goes in the page's own `<style>`.
3. In the JS, escape any `</script` as `<\/script` (the header comment contains
   one) so the inline block doesn't terminate early.
4. Stamp the version: `git -C "<root>" describe --tags --abbrev=7`, leading `v`
   stripped → `v1.0.0` → `data-baked="1.0.0"`, `v1.0.0-2-gabc1234` →
   `data-baked="1.0.0-2-gabc1234"` (same label the Chrome extension bundle and
   html-editor's `pnpm sync-theme` use). If no tag is found (shallow clone),
   run `git -C "<root>" fetch --unshallow --tags` — never invent a version.
   `content="^1"` is the update policy — the file may later be re-baked to any
   newer 1.x by [html-editor](https://github.com/churin1116/html-editor)'s
   `pnpm rebake <dir>`, never across majors.

Do NOT emit `<link>`/`<script src>` pointing at `churin1116.github.io` — that
reintroduces a runtime network dependency and lets hosted theme changes restyle
already-delivered files.

The optional `<meta name="chameleon-project" content="...">` tag opts the page into
**per-project preference storage**. When present, the reader's chosen colour theme is
saved against the project name in `chrome.storage.sync` (account-synced) instead of
the global preference. Useful when the page is part of a multi-file project that
should remember its own theme separately from other Chameleon-aware pages — and
resilient to file moves (the tag travels with the file). Add the same tag to every
file in the project group; omit it for one-off artifacts.

The `<meta name="chameleon" ...>` tag is **mandatory** in generate mode.
The Chrome extension uses it to detect whether a page should be themable, and
displays a "not detected" notice on pages that lack it. (Detection keys on the
tag's presence; `content` carries the rebake policy, `data-baked` the exact
inlined version.)

## Page-declared defaults (`data-theme` / `data-style`)

`<html data-theme="..." data-style="...">` declares the artifact's **preferred
initial appearance**. theme.js applies this on first visit when the reader has
no stored preference yet. Once the reader picks any theme/style via the Chrome
extension, that choice becomes sticky across all Chameleon pages and the
page-declared defaults stop applying.

- Pick the `data-theme` that best fits the artifact's purpose: `claude` for
  warm/editorial Anthropic-feeling pages, `midnight` for moody decks, `forest`
  for calm/natural pages, etc. — see `theme/v1/theme.css` for the full list.
- Pick the `data-style` that fits the typographic feel: `default` (sans),
  `editorial` (serif headings + paper-like cards), `mono` (terminal/ASCII).
- When uncertain, default to `data-theme="light" data-style="default"`.

## Rules

1. **Colors only via classes or variables.** Never write `color: #...`, `background: rgb(...)`, etc. Use:
   - Utility classes: `bg-primary`, `text-muted`, `border`, etc.
   - Or CSS variables in custom styles: `color: var(--primary)`, `background: var(--surface)`
2. **Layout/spacing in custom `<style>`** is fine. Padding, gaps, grid, flex, font-sizes are all theme-independent.
3. **No frameworks alongside.** Don't pull in Tailwind, Bootstrap, etc. unless explicitly asked.
4. **Default to `data-theme="light"`** on the `<html>` element. Theme.js reads `prefers-color-scheme` and overrides if needed.
5. **No theme picker UI** unless the user is building an example/demo. The Chrome extension owns the runtime picker.
6. **No "Chameleon" branding in user-visible text — absolutely forbidden.** Never emit phrases like `Themed by Chameleon`, `Powered by Chameleon`, `Generated by Chameleon`, or any other text containing the word "Chameleon" (or "chameleon", any casing) inside `<body>` text content, footers, badges, tooltips, `aria-label`, `title` attributes, or anywhere a human reader would see it. The functional `<meta name="chameleon" content="v1">` tag in `<head>` is the ONLY permitted occurrence of the word — that one is mandatory. If you find yourself writing a footer credit, omit it.

## Design quality

The contract above keeps the page *themable*. This section keeps it from looking like
generic AI output. **Read this before writing the first byte of HTML.**

If the user is asking for anything that should "look good" — a report, a dashboard, a
landing page, an artifact they'll show someone — first invoke the **`frontend-design`**
skill mentally for aesthetic direction (tone, typography, spatial composition,
distinctive details). Then translate every aesthetic decision into Chameleon
variables/classes. The two skills compose: frontend-design picks the *what*,
Chameleon enforces the *how*.

### 1. Direction first, palette second

Before touching the keyboard, pick **one** direction and commit:

- *Quiet utility (default)* — clean, sans, light background, restrained accents, mono captions. Pairs with `light` + `default`. **This is the safe default** — reach for it unless the content clearly invites another direction. (See the reference implementation below.)
- *Editorial / paper* — serif headings, generous whitespace, paper-like cards. Warm and document-like. **Opt in** when the user wants a report/artifact to feel editorial or "designed"; pairs with `claude` + `editorial`.
- *Moody / atmospheric* — dark canvas, single accent, ample negative space. Pairs with `midnight`/`dark` + `default`.
- *Terminal / report* — `mono` style, ASCII rules, no rounded corners. Pairs with anything + `mono`.

Unless the user asks for warmth, a "designed"/editorial feel, or a dark deck, **default to `light` + `default`** (normal, neutral, sans). Only switch to `claude`/`editorial` or a dark theme on an explicit cue.

You are not picking a palette — Chameleon already has those. You are picking which
*part of the contract* to lean on (serif vs sans, dense vs airy, accent-heavy vs
restrained). One direction, executed precisely, beats three half-applied vibes.

### 2. Typography rhythm

Define a small scale up front in the custom `<style>` and reuse it. This is what
keeps editorial pages from feeling like a wall of `font-size: 16px`:

```css
.t-display { font-family: var(--font-serif); font-size: 40px; line-height: 1.1; font-weight: 500; letter-spacing: -0.01em; }
.t-h1      { font-family: var(--font-serif); font-size: 28px; line-height: 1.2; font-weight: 500; letter-spacing: -0.01em; }
.t-h2      { font-family: var(--font-serif); font-size: 22px; line-height: 1.3; font-weight: 500; }
.t-body    { font-family: var(--font-sans);  font-size: 15px; line-height: 1.55; }
.t-small   { font-family: var(--font-sans);  font-size: 13px; line-height: 1.5; color: var(--text-muted); }
.t-caption { font-family: var(--font-mono);  font-size: 11px; line-height: 1.4; color: var(--text-subtle); letter-spacing: 0.06em; text-transform: uppercase; }
```

- `--font-sans` is Zen Kaku Gothic New, and the baked theme already imports it from Google Fonts — don't add your own `<link>` for it or hard-code another sans on `body`.
- Under the default `data-style="default"`, use `--font-sans` for headings. Reserve `--font-serif` for display/h1/h2 only when you have deliberately opted into `data-style="editorial"`.
- Mono captions/eyebrows are the cheapest "this was designed" signal on a page. Use them.
- Body 14–16px, line-height 1.5–1.6. Don't go below 13 except for captions.

### 3. Spatial composition

- **Container width**: 720–980px for editorial pages. 1100–1280px for dashboards. Never 100vw text.
- **Vertical rhythm**: section gaps in multiples of 8 (32 / 48 / 64). Inside a section, 8/12/16/20.
- **Eyebrows + `<hr>`**: open each section with a mono-uppercase eyebrow, then `<hr>` (Chameleon's auto-styled rule), then the heading. Birchline-style. Cheap, distinctive.
- **Whitespace > dividers**: prefer breathing room over visible borders. Use `--border-subtle` not `--border` for in-card dividers.
- **Paragraph-level `max-width` only when center- or right-aligned.** Do NOT put `max-width: 72ch` / `78ch` / any `ch` cap on a default left-aligned paragraph — it creates an awkward unexplained gap on the right inside an already-bounded container, and the reader perceives "this block is narrower than everything else" rather than "good line length." Manage line length at the **container** (`.page { max-width: 920px }`), not per paragraph. Per-paragraph `max-width` is allowed only when the paragraph itself is `text-align: center` or `text-align: right` — there, the constraint reads as intentional because the alignment is doing visual work. This applies to lead paragraphs, body `<p>`, list items, etc. — anything left-aligned inherits its width from the container.

### 4. Restraint over noise

Default posture is **calm**. Add atmosphere only when the content invites it.

- **Cards**: 1px `--border` on `--surface`. No drop shadow by default. Editorial cards live and die by border weight + interior padding (18–24px), not by elevation.
- **Borders**: 1px is plenty. 1.5–2px only on hero/structural elements. Avoid 3px+.
- **Radius**: 8–12px for cards, 6px for buttons/inputs, 999px for pills/badges. Don't mix four different radii on one screen.
- **Accents are scarce**: `--primary` shows up 1–2 times per viewport (CTA, one badge). Beyond that, use `--text-muted` or `--text-subtle`.
- **Soft tints** for callouts, status rows, subtle backgrounds — use `color-mix`:
  ```css
  background: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
  ```

### 5. Motion

- Hover: color/border shifts at 120–150ms ease. **No `transform` lifts** unless the page's whole personality is playful.
- Focus: 2–3px soft outline using `color-mix(var(--primary), 18%, transparent)`. Never the browser default.
- Page-load reveals, scroll-triggered animations, parallax: only when explicitly asked. They almost always feel AI-slop on a static report.

### 6. Anti-patterns — the AI-slop checklist

If the page contains any of these, stop and reconsider:

- 🚫 **Glassmorphism** (`backdrop-filter: blur`, semi-transparent white over a gradient) — read as "AI default" instantly.
- 🚫 **Purple/blue gradient backgrounds** — `linear-gradient(135deg, #0f172a, #312e81, ...)` is the single most overused AI aesthetic.
- 🚫 **Glowing accent on dark** with neon halo / box-shadow.
- 🚫 **`transform: translateY(-2px)` on every card hover** — the AI tell of 2024–2025.
- 🚫 **Inter / Roboto / system-ui as the headline font** when an editorial direction was picked.
- 🚫 **"Welcome to ..." h1 + lorem ipsum body + three identical feature cards.**
- 🚫 **Emojis as the only visual element** (decorating headings, bullet points). Use sparingly, for content meaning, not decoration.
- 🚫 **Centering everything**. Left-align body text. Center only display headers and short callouts.
- 🚫 **One card style copy-pasted N times** — vary card density / hierarchy when content varies.

### 7. When in doubt, copy the reference below

The reference implementation in the next section covers ~80% of "report / dashboard /
artifact" cases. Start from it and remove what you don't need rather than building up
from a blank page.

## Prefer these patterns

- **Cards**: `<div class="card">` (already styled — surface bg, border, padding)
- **Buttons**: `<button class="btn btn-primary">`, `btn-secondary`, `btn-ghost`
- **Alerts**: `<div class="alert alert-success">`, `alert-warning`, `alert-danger`
- **Pills/tags**: `<span class="pill">`
- **Section dividers**: `<hr>` (uses `--border` automatically)
- **Code blocks**: wrap in `<pre>` with custom layout styles, use `var(--surface-2)` background

## Progressive disclosure — collapse low-priority content (default closed)

Not everything on a page deserves equal vertical weight. **Content of low display
priority should be collapsed by default**, not deleted — fold it so the reader sees the
live/important material first and can expand the rest on demand. Use the native
`<details>`/`<summary>` element (no JS required).

**Fold-by-default (closed) when the content is:**

- **Rejected / superseded ideas** (`没`, "we considered X but dropped it") — keep for the
  decision record, but don't let it compete with the adopted direction.
- **Optional deep-dives / appendices** — supporting detail a reader can skip.
- **Long evidence dumps, raw tables, methodology** — reference material, not the headline.
- **Anything explicitly marked archival / "for the record".**

Leave expanded (or don't fold) the current thesis, the decision, the recommendation.

**The pattern** — a Chameleon-styled disclosure, **shipped in the v1 contract**. Just add
`class="fold"` to a `<details>`; no CSS needed. (CSS shown for reference / local override:)

```css
details.fold { border: 1px dashed var(--border-strong); border-radius: 12px; background: color-mix(in srgb, var(--text-subtle) 5%, transparent); }
details.fold > summary { list-style: none; cursor: pointer; padding: 14px 18px; display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
details.fold > summary::-webkit-details-marker { display: none; }
details.fold > summary::before { content: "▸"; font-family: var(--font-mono); color: var(--text-subtle); }
details.fold[open] > summary::before { content: "▾"; }
details.fold > summary .fold-title { font-family: var(--font-serif); font-weight: 500; color: var(--text-muted); }
details.fold > summary .fold-note { font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-subtle); padding: 2px 8px; border: 1px solid var(--border-subtle); border-radius: 999px; }
details.fold .fold-body { padding: 0 18px 18px; }
details.fold[open] { background: var(--surface); }
```

```html
<!-- Closed by default: omit the `open` attribute. Add `open` only to start expanded. -->
<details class="fold">
  <summary><span class="fold-title">却下した案 — …</span><span class="fold-note">没・クリックで展開</span></summary>
  <div class="fold-body">
    <hr>
    <!-- the low-priority content; preserved, just folded away -->
  </div>
</details>
```

Rules: **never use `open` for low-priority content** (that defeats the purpose); muted
title color signals "de-emphasized"; the marker (▸/▾) and a short note ("没", "appendix",
"detail") tell the reader what they're expanding. Folding ≠ deleting — the content stays
in the document and in the page's text for search.

> Shipped in `theme/v1/theme.css` (v1, additive) — no inlining needed.

## Highlight the takeaways — `<mark>` (reading documents, on by default)

For documents people read to understand something — reports, research
summaries, guides, comparisons, plans — **mark the sentences that carry the
conclusion with `<mark>` by default**, even when the user doesn't ask. Someone
who reads only the highlights should come away with the answer.

- **What to mark**: a section's conclusion, a number that changes a decision,
  a correction ("X is wrong; it is Y"). Mark a phrase or one sentence, never a
  whole paragraph.
- **How many**: about one per section, roughly 3–10 in a document. If
  everything is highlighted, nothing is.
- **`<mark>` is not `<strong>`**: `<strong>` stays for terms, labels and
  figures inside a sentence; `<mark>` means "if you read only this". They can
  nest (`<mark><strong>…</strong></mark>`) when the key sentence is already bold.
- **Skip it** for app/site UI, forms, dashboards and email templates, where
  highlights turn into noise.
- The same rules apply when the user asks to add highlights to an existing
  Chameleon document.

`mark` is not styled by theme.css yet. Put this in the **page's own `<style>`**
after the theme blocks (never inside `data-chameleon-theme`):

```css
mark { background: color-mix(in srgb, var(--warning) 30%, transparent); color: inherit; padding: 0 .15em; border-radius: 3px; }
```

## Heatmap tables — judgements as color (use when it fits)

When a table crosses items with sources or options and **every cell is a
judgement from a short scale** — e.g. a prior-art matrix (書かれている / 一部 /
書かれていない / 確かめていない), a requirements check (満たす / 一部 / 満たさない),
a feature comparison (対応 / 一部 / 非対応) — **color the cells by default
instead of writing ○△×✓ symbols**. In a dense grid the eye finds color far
faster than glyphs.

- **No symbols in the cells.** The color carries the judgement. A short note
  (a few words: 「ESSを毎週」「窓口」) may stay in the cell.
- **Only the "unknown" cell keeps a text mark (`？`).** Grey alone does not read
  as "not checked".
- **Pick the direction and say it.** Red = the end the reader must worry about
  (e.g. someone else already disclosed it), green = room / fine, amber = partly,
  grey = unknown. Put the reading in one sentence under the legend
  (「赤いほど、ほかの人がすでに書いている。緑は、読んだ範囲では書かれていない。」).
- **Legend in a borderless card** (`bg-surface-2 rounded-lg`, no border) right
  below the sentence that says what the colors judge, with a swatch per level.
- **Fixed columns.** `table-layout: fixed` with explicit widths for the label
  columns, and let `td.k` wrap — otherwise long labels spill into the next
  column. Turn off the uppercase `thead` for Japanese and product names.
- **Wide grids print landscape** (`@page { size: A4 landscape; }` in the page's
  `<style>`), and set `print-color-adjust: exact` so PDFs keep the colors.
- **Skip it** for continuous numbers (use a real chart / sequential scale — the
  `dataviz` skill), and for a handful of cells (just write the sentence).

Not in theme.css yet. Put this in the **page's own `<style>`** after the theme
blocks (never inside `data-chameleon-theme`):

```css
.table.heat { table-layout: fixed; width: 100%; }
.table.heat thead th { text-transform: none; letter-spacing: .02em; }
.table.heat td.k { white-space: normal; }
.heat-hi, .heat-mid, .heat-lo, .heat-unk { color: var(--text); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.heat-hi  { background: color-mix(in srgb, var(--danger) 30%, transparent); }
.heat-mid { background: color-mix(in srgb, var(--warning) 30%, transparent); }
.heat-lo  { background: color-mix(in srgb, var(--success) 22%, transparent); }
.heat-unk { background: color-mix(in srgb, var(--text) 9%, transparent); color: var(--text-muted); }
.table.heat td.heat-hi, .table.heat td.heat-mid, .table.heat td.heat-lo, .table.heat td.heat-unk {
  border-bottom: 3px solid var(--canvas); border-left: 3px solid var(--canvas);
  vertical-align: middle; font-size: 11.5px; line-height: 1.5;
}
.heat-legend { padding: 12px 18px; margin: 10px 0 20px; break-inside: avoid; }
.heat-legend .sw { display: inline-block; min-width: 34px; height: 20px; line-height: 20px; text-align: center;
  border-radius: 4px; margin-right: 8px; vertical-align: -4px; font-weight: 600; }
.heat-legend > span { display: inline-block; margin: 4px 22px 4px 0; font-size: 14px; }
```
```html
<p class="small">表の色は、ほかの人の論文・特許について付けた判定です。</p>
<div class="heat-legend bg-surface-2 rounded-lg">
  <p class="eyebrow">表の見方</p>
  <span><span class="sw heat-hi"></span>書かれている</span>
  <span><span class="sw heat-mid"></span>一部・形が違う</span>
  <span><span class="sw heat-lo"></span>読んだ範囲では書かれていない</span>
  <span><span class="sw heat-unk">？</span>確かめていない</span>
  <p class="small">赤いほど、ほかの人がすでに書いている。緑は、読んだ範囲では書かれていない。</p>
</div>
<table class="table heat">
  <thead><tr><th style="width:14%">要素</th><th style="width:24%">自分たちの中身</th><th>論文A 2018</th><th>特許B</th></tr></thead>
  <tbody>
    <tr><td class="k">入力：日誌</td><td>毎朝の睡眠日誌</td><td class="heat-hi"></td><td class="heat-mid">週1回だけ</td></tr>
    <tr><td class="k">決める人</td><td>医師が承認・修正</td><td class="heat-lo"></td><td class="heat-unk">？</td></tr>
  </tbody>
</table>
```

Files the html-editor manages (`data-html-editor="1"`) rebuild their `<head>`
on save and drop the page's own `<style>`, so a heatmap there loses its colors.
Keep heatmap pages out of the editor, or first add these classes to the editor's
page-class CSS (`PAGE_CLASSES_CSS` in `src/lib/html-template.ts` and
`src/app/globals.css`).

## Structural patterns (shipped in the v1 contract)

The patterns hand-rolled in nearly every report/dashboard — now **part of the v1 contract**
(`theme/v1/theme.css`). Use the classes; no inlining needed. Colors route through variables
and fonts use `--font-heading/body/code`, so they theme correctly. CSS shown for reference
/ local override.

### Tables — `.table`

The single most re-implemented pattern. Opt-in class so bare `<table>` stays untouched.

```css
.table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.table th, .table td { text-align: left; padding: 9px 12px; vertical-align: top; border-bottom: 1px solid var(--border-subtle); }
.table thead th { font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); border-bottom: 1px solid var(--border-strong); }
.table tbody tr:last-child td { border-bottom: none; }
.table tr.row-em td { background: color-mix(in srgb, var(--primary) 7%, transparent); } /* highlighted row */
.table td.num { font-family: var(--font-mono); white-space: nowrap; }                   /* numeric cell */
.table td.k { white-space: nowrap; font-weight: 500; }                                  /* key/label cell */
```
```html
<table class="table">
  <thead><tr><th>項目</th><th>値</th></tr></thead>
  <tbody>
    <tr class="row-em"><td class="k">主要</td><td class="num">42</td></tr>
    <tr><td class="k">副次</td><td class="num">7</td></tr>
  </tbody>
</table>
```

### Stat / KPI blocks — `.stat-grid`

At-a-glance metric strip. Hairline grid via a `--border` background showing through 1px gaps.

```css
.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
.stat-item { background: var(--surface); padding: 12px 14px; }
.stat-label { font-family: var(--font-mono); font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-subtle); font-weight: 600; margin-bottom: 3px; }
.stat-value { font-family: var(--font-serif); font-size: 22px; font-weight: 500; line-height: 1.1; color: var(--text); }
.stat-value .unit { font-family: var(--font-sans); font-size: 13px; color: var(--text-muted); }
```
```html
<div class="stat-grid">
  <div class="stat-item"><div class="stat-label">対象</div><div class="stat-value">250<span class="unit"> 名</span></div></div>
  <div class="stat-item"><div class="stat-label">期間</div><div class="stat-value">4<span class="unit"> 週</span></div></div>
</div>
```

### Tabs — pure CSS (`.tabs`, no JS)

**Reach for tabs early — a long page is a design failure, not a neutral default.** Any report
that runs past roughly 8 sections (or a body over ~30KB) makes the reader scroll past the thing
they came for. Tabs are the cheapest fix in the contract: no JS, no per-page script, and
`data-persist` remembers where the reader was. Default to tabs for research plans, literature
reviews, comparison memos, dashboards, and any doc a reader returns to for one specific section.

Group panels by **what the reader is looking for**, not by even size — and:

- **Keep document order.** If sections are numbered (§1…§10), group them contiguously. Hoisting
  the conclusion into tab 1 breaks the numbering the reader is navigating by; put a TL;DR panel
  first instead, and leave the numbered run intact.
- **Every section goes inside a panel.** A `<section>` left outside `.tab-panels` renders
  always-visible and silently breaks the model — the trap when someone later appends a section.
- **Label the tab, then describe it** — a one-line `.t-meta` under the tab bar saying what's in
  the panel. Drop it when it just restates the panel's first heading.
- **Cap at 8.** More than that means the doc wants splitting into files, not more tabs.

**Don't tab when:**

- The page already has search / filter / collapse over a uniform list (a catalog of N items).
  Those mechanisms partition the same content and will fight each other — the filter's results
  end up split across tabs. `details.fold` + filters is the right pattern there.
- The page's main use is **Ctrl+F**, or other pages **deep-link into its sections** (`#anchor`).
  Hidden panels are `display:none`: browser find won't reach them and an `#anchor` into a
  collapsed panel won't reveal it. Check for inbound `page.html#…` links before tabbing.
- The file is html-editor-managed (`<article … data-html-editor="1">`, e.g. a `/chameleon null`
  file or a copy of one). The editor flows that body through TipTap, which drops the radios,
  `nav`, `label` and `section` the tabs are built from — the tab bar disappears on open, and a
  save writes the stripped body back. Either leave the tabs out, or drop the marker so the
  editor opens the file as a hand-written page, where tabs work (2026-12-03).

Printing is safe — the v1 `@media print` block expands every panel, so PDFs stay complete.

JS-free, **position-based** (mapping via `:has()` — no per-id CSS rules). Write **HTML only**:
radios first, then `nav.tab-list` of labels, then `.tab-panels` of `.tab-panel`s, all in the
same order. Labels use `for="<radio id>"` for clickability. Supports up to 8 tabs.

```html
<div class="tabs">
  <input type="radio" name="tabset1" id="g1t1" checked>
  <input type="radio" name="tabset1" id="g1t2">
  <input type="radio" name="tabset1" id="g1t3">
  <nav class="tab-list">
    <label for="g1t1">Overview</label><label for="g1t2">Detail</label><label for="g1t3">Sources</label>
  </nav>
  <div class="tab-panels">
    <section class="tab-panel">…</section>
    <section class="tab-panel">…</section>
    <section class="tab-panel">…</section>
  </div>
</div>
```
Per tab group: unique `name=` and page-unique ids; keep radio / label / panel counts and
order aligned. For rich a11y use real ARIA tabs with JS — this CSS-only version is for static
reports. (Requires `:has()` — fine in modern browsers.)

**Persistence (opt-in).** Bare `.tabs` is stateless — it resets to the `checked` radio on
reload. To make the reader's tab survive reloads + navigation, add `data-persist="<key>"` to
the `.tabs` container; theme.js restores the saved radio on load (scoped per pathname + key)
and saves on change. No per-page script needed; a FOUC guard (scoped to `html[data-chameleon]`
so it no-ops when JS is off) hides panels until restore completes, so no default-tab content
flash. Note the tab-bar *highlight* may briefly show the default before correcting — acceptable
for most pages. If you need **zero flash including the highlight** (e.g. a roadmap/dashboard
where the bar must paint correct on first frame), hand-roll the `html[data-active-tab]` +
`<head>` inline-script pattern instead (reads localStorage and sets the attribute before first
paint; per-page, not part of the contract).

```html
<div class="tabs" data-persist="report">   <!-- remembers last tab under this key -->
  <input type="radio" name="rep" id="r1" checked><input type="radio" name="rep" id="r2">
  <nav class="tab-list"><label for="r1">概要</label><label for="r2">詳細</label></nav>
  <div class="tab-panels"><section class="tab-panel">…</section><section class="tab-panel">…</section></div>
</div>
```

### Copy boxes — `.copybox` (theme.js adds the button)

For text the reader **pastes somewhere else**: an application form's fields, a registry's
boxes, an email body. Wrap each pasteable unit in `.copybox`. theme.js gives every box a copy
button (top-right of the *box*, so it never meets the extension's palette) and copies the box
as plain text laid out the way it reads. **Don't hand-write a copy script.** `innerText` and
the usual "newline before and after every block" walker both put a blank line after a heading
and between list lines, which the reader then deletes by hand in the form.

| In the box | Copied as |
| --- | --- |
| `<p>` after `<p>` | a blank line between them |
| heading: `<h1>`–`<h6>`, `<dt>`, `<summary>`, `<p class="lead-line">`, or a line that is only `【…】` | one newline after it |
| list line: `<li>`, `<p class="li">`, or a line starting with `・` `•` `◦` `①`–`⑳` | one newline between the lines, and after the paragraph that introduces them |
| `<ul>` / `<ol>` items | the marker the page shows (`・`, or `- ` on a non-Japanese page; `1.` `2.` …), none under `list-style: none` |
| `<p></p>` / `<p><br></p>` | a deliberate blank line (e.g. right after a heading) |
| `<br>` | a line break inside the paragraph |
| table row | `a \| b`, one row per line |
| `.no-copy`, `[hidden]`, form controls | left out (shown on the page, not copied) |

A line break in the source becomes nothing next to Japanese text and one space between Latin
words, so long source lines can be wrapped freely (under `white-space: pre-wrap` it stays a
line break, and a `<br>` at the end of a source line counts once with it). For a box headed for **Word, a spreadsheet
cell or a slide**, add `data-copy-mode="lines"`: one newline everywhere, and a blank line only
for each empty `<p></p>`. Blank lines there become empty paragraphs to delete by hand.

```html
<div class="copybox">
  <p class="lead-line">【着想】</p>
  <p>夜、寝付けない日が週の半分以上ある。</p>
  <p>理由は3つあります。</p>
  <p class="li">・一つ目</p>
  <p class="li">・二つ目</p>
</div>
<!-- copies as  【着想】⏎夜、…ある。⏎⏎理由は3つあります。⏎・一つ目⏎・二つ目 -->
```

A box that already contains a `.copy-btn` is left to the page's own script. After injecting
boxes dynamically, call `Chameleon.copyBoxes()`. `Chameleon.copyText(box)` returns the text
(e.g. for a character counter next to the box) and `Chameleon.copy(text)` puts any string on
the clipboard. The button is hidden in print, and html-editor drops it on save.

## Print / PDF

The v1 contract ships sensible `@media print` defaults: keeps theme colors/tints, hides
`.no-print`, `.copy-btn` and `.tab-list`, **expands all tab panels and folded `.fold` content** so the PDF
is complete, avoids mid-element page breaks on `.card` / `.stat-grid` / `.table` rows /
`details.fold`, and sets 16mm page margins. Add page-specific `@media print` overrides only
when you need them (e.g. to keep `没`/appendix folds *out* of the PDF, re-hide `.fold-body`).

## When the design needs more

- For state tints (e.g., a soft success bg), use `color-mix()`:
  ```css
  background: color-mix(in srgb, var(--success) 12%, var(--canvas));
  ```
- For shadows, use `color-mix()` with `--text` for theme-aware shadows:
  ```css
  box-shadow: 0 4px 12px color-mix(in srgb, var(--text) 10%, transparent);
  ```

## Reference implementation

A self-contained editorial report template. Copy as a starting point; delete the sections
you don't need. Every visual decision routes through Chameleon — switching theme/style
via the Chrome extension repaints the whole page consistently.

```html
<!doctype html>
<html lang="en" data-theme="light" data-style="default">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="chameleon" content="^1" data-baked="<version>">
<title>Q3 Review — Birchline</title>
<style data-chameleon-theme>/* theme/v1/theme.css, inlined — see § Baking the theme */</style>
<script data-chameleon-theme>/* theme/v1/theme.js, inlined */</script>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 56px 24px 96px;
    font-size: 15px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .page { max-width: 920px; margin: 0 auto; }

  /* Type scale — define once, reuse everywhere. */
  .t-eyebrow { font-family: var(--font-mono); font-size: 11px; line-height: 1.4; color: var(--text-subtle); letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 6px; }
  .t-display { font-family: var(--font-sans); font-size: 38px; line-height: 1.15; font-weight: 600; letter-spacing: -0.01em; margin: 0 0 8px; }
  .t-h2      { font-family: var(--font-sans); font-size: 24px; line-height: 1.3; font-weight: 600; margin: 0 0 8px; }
  .t-lead    { font-size: 17px; line-height: 1.55; color: var(--text-muted); margin: 0; }
  .t-caption { font-family: var(--font-mono); font-size: 11px; color: var(--text-subtle); letter-spacing: 0.06em; text-transform: uppercase; }

  header.page-header { margin-bottom: 56px; }

  section { margin-bottom: 56px; }
  section > hr { margin: 12px 0 24px; }

  /* Stat row — mono captions over serif numbers. */
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; }
  .stat { padding: 18px 20px; }
  .stat .label { font-family: var(--font-mono); font-size: 11px; color: var(--text-subtle); letter-spacing: 0.06em; text-transform: uppercase; margin: 0 0 8px; }
  .stat .value { font-family: var(--font-sans); font-size: 30px; font-weight: 600; line-height: 1; letter-spacing: -0.01em; margin: 0; }
  .stat .delta { font-family: var(--font-mono); font-size: 12px; margin-top: 8px; }

  /* Card grid for items. */
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
  article.card.note { display: flex; flex-direction: column; gap: 8px; padding: 18px 20px; }
  article.card.note .h { font-size: 15px; font-weight: 500; line-height: 1.45; }
  article.card.note .meta { display: flex; gap: 14px; font-size: 12px; color: var(--text-subtle); }
  article.card.note .meta .key { font-family: var(--font-mono); font-size: 11px; opacity: 0.7; margin-right: 4px; }

  /* Callout — soft tint via color-mix. */
  .callout { padding: 16px 18px; border-radius: 12px; border: 1px solid; }
  .callout.success { background: color-mix(in srgb, var(--success) 10%, transparent); border-color: color-mix(in srgb, var(--success) 30%, transparent); color: var(--success); }
  .callout.warning { background: color-mix(in srgb, var(--warning) 10%, transparent); border-color: color-mix(in srgb, var(--warning) 30%, transparent); color: var(--warning); }

  /* Footer — quiet, mono, full-width hairline. */
  footer.page-footer { margin-top: 80px; padding-top: 16px; border-top: 1px solid var(--border-subtle); font-family: var(--font-mono); font-size: 11px; color: var(--text-subtle); display: flex; justify-content: space-between; }
</style>
</head>
<body class="bg-canvas text-base">
<div class="page">

  <header class="page-header">
    <p class="t-eyebrow">QUARTERLY · INTERNAL</p>
    <h1 class="t-display">Q3 review</h1>
    <p class="t-lead">A short narrative of what shipped, what slipped, and what we're betting on next.
      Numbers below are point-in-time; the dashboard is the source of truth.</p>
  </header>

  <section>
    <p class="t-eyebrow">Numbers</p>
    <hr>
    <div class="stats">
      <div class="card stat">
        <p class="label">Active users</p>
        <p class="value">12,489</p>
        <p class="delta text-success">▲ 12.4% vs Q2</p>
      </div>
      <div class="card stat">
        <p class="label">Conversion</p>
        <p class="value">3.21%</p>
        <p class="delta text-warning">▼ 0.3% vs Q2</p>
      </div>
      <div class="card stat">
        <p class="label">Revenue</p>
        <p class="value">$148k</p>
        <p class="delta text-success">▲ 6.8% vs Q2</p>
      </div>
      <div class="card stat">
        <p class="label">Churn</p>
        <p class="value">1.04%</p>
        <p class="delta text-danger">▲ 0.2% vs Q2</p>
      </div>
    </div>
  </section>

  <section>
    <p class="t-eyebrow">Highlights</p>
    <hr>
    <div class="grid">
      <article class="card note">
        <div class="h">Onboarding rewrite shipped</div>
        <div class="meta"><span><span class="key">owner</span>kana</span><span><span class="key">date</span>2026-09-02</span></div>
      </article>
      <article class="card note">
        <div class="h">Payment processor migration complete</div>
        <div class="meta"><span><span class="key">owner</span>ren</span><span><span class="key">date</span>2026-09-14</span></div>
      </article>
      <article class="card note">
        <div class="h">New self-serve plan tier</div>
        <div class="meta"><span><span class="key">owner</span>aoi</span><span><span class="key">date</span>2026-09-22</span></div>
      </article>
    </div>
  </section>

  <section>
    <p class="t-eyebrow">Notes</p>
    <hr>
    <div style="display: grid; gap: 10px;">
      <div class="callout success">All services nominal — no incidents in 14 days.</div>
      <div class="callout warning">Cache hit rate trending below target — investigate before EOQ.</div>
    </div>
  </section>

  <footer class="page-footer">
    <span>Generated 2026-10-01</span>
  </footer>

</div>
</body>
</html>
```

### Why this template works

- **Eyebrow + `<hr>` + heading** is the load-bearing pattern. It signals "designed" before any content arrives.
- **Mono for labels/captions, sans for headlines and body.** Distinct voices, never crossed. (For an editorial variant, swap headline/number fonts to `--font-serif` and set `data-style="editorial"`.)
- **Cards have no shadow.** Just `--surface` on `--canvas` with a 1px `--border`. The composition does the work, not the elevation.
- **Weighted sans numbers** for stats — neutral and legible. (Serif numbers read more "report"; switch to `--font-serif` under `editorial` if you want that.)
- **Callouts use `color-mix` for soft tints** — they survive every theme switch (light/dark/midnight/claude) because they're derived from the semantic state colors, not literal hex.
- **Footer is a thin mono row** — closes the page without competing for attention.

The default here is `light` + `default` (neutral, sans). If the user asks for a
warm/editorial feel, swap to `data-theme="claude" data-style="editorial"` (and use
`--font-serif` for headings); for a darker/moodier report, swap `data-theme` to
`midnight`. The entire page repaints — no other changes needed. That's the
contract paying for itself.

## Final self-check before emitting

- [ ] `<meta name="chameleon" content="v1">` is in the `<head>`.
- [ ] **The word "Chameleon" appears ONLY inside the `<meta name="chameleon">` tag — nowhere else.** No "Themed by Chameleon" footer, no badge, no credit line, no tooltip. Grep your output for `chameleon` (case-insensitive); the only match must be the meta tag.
- [ ] No hardcoded hex/rgb in markup or custom CSS (except theme presets if defining one).
- [ ] `<link>` and `<script>` for theme.css/js are in `<head>`, theme.js without `defer`.
- [ ] `<html>` has both `data-theme` and `data-style` set (page-declared defaults — chosen to fit the artifact, or `light`/`default` when in doubt).
- [ ] Custom `<style>` only contains layout/spacing/typography (no colors).
- [ ] Text meant to be pasted elsewhere sits in `.copybox` (theme.js copies it); no hand-written copy script.
- [ ] Reading documents (report, summary, guide, comparison, plan): the takeaways are marked with `<mark>` (about one per section), and the `mark` rule is in the page's own `<style>` (theme variables only, no hex).
- [ ] Body uses `bg-canvas` (or another `bg-*` variant).
- [ ] At least one **eyebrow** label appears (mono uppercase) — or the page has a clear stylistic reason to omit it.
- [ ] No glassmorphism, no purple/blue gradient bg, no `translateY(-Xpx)` hover lift. (See § Anti-patterns.)
- [ ] Typography scale defined once, reused — not ad-hoc `font-size:` everywhere.
- [ ] Container `max-width` set (≤980px editorial / ≤1280px dashboard) — not 100vw text.
