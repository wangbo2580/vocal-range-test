// The site's own visual recipe: the warm-black stage with brass accents of
// the approved design. PageRenderer links this sheet into every page's head;
// the page geometry (container widths, spacing scale) is the platform's
// layout kit in app/frame.css. This sheet only paints: colour, type, the
// controls' states, the keyboard strip and the sections' tone steps.
export const recipeStyles: string = `
:root {
  --background: #171210;
  --surface: #221b16;
  --surface-raised: #2b2119;
  --text: #f3eae0;
  --text-muted: #bda999;
  --line: #40332a;
  --line-strong: #8a7156;
  --accent: #e8a23c;
  --accent-hover: #f2b558;
  --accent-active: #c9881f;
  --on-accent: #221503;
  --accent-soft: rgba(232, 163, 60, 0.13);
  --accent-line: rgba(232, 163, 60, 0.45);
  --sage: #a9c6a0;
  --sage-ink: #14200f;
  --sage-soft: rgba(169, 198, 160, 0.12);
  --bad: #e9987f;
  --font-display: "Instrument Serif", Georgia, "Times New Roman", serif;
  --font-text: "Figtree", system-ui, -apple-system, "Segoe UI", sans-serif;
  --radius: 18px;
  --radius-control: 10px;
}

/* ---------- base ---------- */
html { scroll-behavior: smooth; }
body {
  background: var(--background);
  color: var(--text);
  font-family: var(--font-text);
  font-size: 1.0625rem;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
::selection { background: var(--accent); color: var(--on-accent); }
h1, h2, h3 { line-height: 1.15; text-wrap: balance; }
h1, .display {
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(2.4rem, 1.2rem + 3.4vw, 3.9rem);
  letter-spacing: 0.005em;
}
h2 {
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(1.7rem, 1.2rem + 1.4vw, 2.3rem);
}
h3 { font-weight: 700; font-size: 1.15rem; }
p { text-wrap: pretty; }
a { color: var(--text); text-underline-offset: 3px; }
a:hover { color: var(--accent-hover); }
/* Links inside reading prose are underlined, so they differ from their text by more than colour. */
main p a, main li a, main td a, main figcaption a, main dd a {
  text-decoration: underline; text-decoration-thickness: 1px;
}
main p a:hover, main li a:hover, main td a:hover, main figcaption a:hover, main dd a:hover { color: var(--accent-hover); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
main { display: block; }
small, .small { font-size: 0.9375rem; color: var(--text-muted); }
.muted { color: var(--text-muted); }
.serif-num {
  font-family: var(--font-display);
  font-weight: 400;
  font-variant-numeric: lining-nums;
}
.measure { max-width: 66ch; }

.skip-link {
  position: absolute; left: -9999px; top: 0; z-index: 200;
  background: var(--accent); color: var(--on-accent);
  padding: 12px 20px; border-radius: 0 0 var(--radius-control) 0;
  font-weight: 700; text-decoration: none;
}
.skip-link:focus-visible { left: 0; }

/* ---------- header ---------- */
.site-header { background: var(--background); }
.site-header .bar {
  display: flex; align-items: center; gap: 20px;
  min-height: 64px;
}
.brand {
  display: inline-flex; align-items: center; gap: 10px;
  font-weight: 700; text-decoration: none; color: var(--text);
  margin-inline-end: auto; white-space: nowrap;
}
.brand:hover { color: var(--text); }
.brand img, .brand svg { display: block; width: 30px; height: 30px; }
.site-nav { display: flex; align-items: center; gap: 26px; }
.site-nav a { text-decoration: none; color: var(--text-muted); padding: 8px 2px; }
.site-nav a:hover { color: var(--text); }
.site-nav a[aria-current="page"] { color: var(--text); }
.header-actions { display: flex; align-items: center; gap: 12px; }
.header-cta {
  display: inline-flex; align-items: center;
  min-height: 40px; padding: 8px 16px;
  border-radius: var(--radius-control);
  background: var(--accent); color: var(--on-accent);
  font-weight: 700; text-decoration: none;
}
.header-cta:hover { background: var(--accent-hover); color: var(--on-accent); }
.header-cta:active { background: var(--accent-active); }
.header-cta[aria-current="page"] { background: var(--accent-active); }
.menu-button {
  display: none; align-items: center; gap: 8px;
  min-height: 44px; padding: 8px 14px;
  border: 1px solid var(--line-strong); border-radius: var(--radius-control);
  background: transparent; color: var(--text); font: inherit; cursor: pointer;
}
.phone-menu {
  display: none;
  border-top: 1px solid var(--line);
  padding: 14px 0 20px;
}
.phone-menu.open { display: block; }
.phone-menu a, .phone-menu .account-item {
  display: block; padding: 12px 2px;
  color: var(--text); text-decoration: none;
  border-bottom: 1px solid var(--line); font-size: 1.0625rem;
}
.phone-menu a[aria-current="page"] { color: var(--accent); }
.phone-menu .phone-cta { color: var(--accent); font-weight: 700; }
@media (max-width: 860px) {
  .site-nav { display: none; }
  /* On a phone the bar keeps brand + menu only; links, CTA and account live in the drawer. */
  .header-actions > :not(.menu-button) { display: none; }
  .menu-button { display: inline-flex; }
}

/* ---------- footer ---------- */
.site-footer { background: var(--surface); }
.site-footer .groups {
  display: grid; gap: 32px 24px;
  padding: 48px 0 8px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.site-footer h2 { font-family: var(--font-text); font-weight: 700; font-size: 0.9375rem; color: var(--text-muted); margin-bottom: 12px; }
.site-footer ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.site-footer a { color: var(--text); text-decoration: none; }
.site-footer a:hover { color: var(--accent-hover); text-decoration: underline; }
.site-footer .smallprint {
  margin-top: 32px; padding: 20px 0 28px;
  color: var(--text-muted); font-size: 0.9375rem; max-width: 90ch;
}
@media (max-width: 700px) { .site-footer .groups { grid-template-columns: 1fr; } }

/* ---------- sections ---------- */
.section { padding-block: 64px; }
.section.tone { background: var(--surface); }
.section > .shell > * + * { margin-top: 22px; }
.lede { font-size: 1.175rem; color: var(--text-muted); max-width: 62ch; }

/* steps (how it works) */
.steps { display: grid; gap: 26px; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); counter-reset: step; list-style: none; margin: 0; padding: 0; }
.steps li { display: grid; gap: 8px; align-content: start; }
.steps .n { font-family: var(--font-display); font-size: 1.9rem; color: var(--accent); }
.steps p { margin: 0; color: var(--text-muted); }

/* plain content lists */
.points { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }
.points li { display: grid; grid-template-columns: 1.1rem 1fr; gap: 10px; }
.points li::before { content: "–"; color: var(--accent); font-weight: 700; }

/* voice-type table and every data table */
table.data {
  width: 100%; border-collapse: collapse; font-size: 0.9375rem;
  background: var(--surface-raised);
  border: 1px solid var(--line); border-radius: var(--radius-control);
  overflow: hidden;
}
table.data th, table.data td { padding: 12px 16px; text-align: left; border-bottom: 1px solid var(--line); }
table.data thead th { color: var(--text-muted); font-weight: 700; font-size: 0.875rem; }
table.data tbody tr:last-child td { border-bottom: none; }
table.data td.num, table.data th.num { text-align: right; font-variant-numeric: tabular-nums; }
.table-wrap { overflow-x: auto; border-radius: var(--radius-control); }

/* ---------- the tool: stage ---------- */
.vt-stage {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
}
.vt-head { padding: 18px 22px 0; }
.vt-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0; padding: 18px 22px 22px; }
.vt-controls { display: grid; gap: 16px; align-content: start; min-width: 0; }
.vt-result {
  border-left: 1px solid var(--line);
  padding: 4px 0 4px 22px;
  min-width: 0;
}
@media (max-width: 760px) {
  .vt-body { grid-template-columns: 1fr; }
  .vt-result { border-left: none; border-top: 1px solid var(--line); padding: 18px 0 0; margin-top: 18px; }
}

/* keyboard strip */
.kb { position: relative; display: block; height: 74px; margin: 0 22px; user-select: none; }
.kb .white-keys { display: flex; height: 100%; }
.kb .key-white {
  flex: 1 1 0; min-width: 0;
  background: #efe6da; border: 1px solid #cbb9a6; border-top: none;
  border-radius: 0 0 4px 4px; position: relative;
}
.kb .key-black {
  position: absolute; top: 0; width: 1.6%; min-width: 7px; height: 58%;
  background: #0e0b09; border-radius: 0 0 3px 3px; z-index: 2;
  transform: translateX(-50%);
}
.kb .key-white.lit, .kb .key-black.lit { background: var(--accent); border-color: var(--accent-active); }
.kb .key-white.live { background: var(--sage); }
.kb .oct-label {
  position: absolute; bottom: 4px; left: 0; width: 100%; text-align: center;
  font-size: 0.6875rem; color: #6b5645; pointer-events: none;
}
.kb-label { padding: 10px 22px 14px; }
.kb-label .kb-caption { color: var(--text-muted); font-size: 0.9375rem; }

/* mode segmented control */
.seg { display: flex; flex-wrap: wrap; gap: 6px; }
.seg [role="radio"], .seg button {
  appearance: none; border: 1px solid var(--line-strong);
  background: transparent; color: var(--text-muted);
  border-radius: 999px; padding: 8px 14px; min-height: 44px;
  font: inherit; font-size: 0.9375rem; cursor: pointer;
}
.seg [aria-checked="true"] {
  background: var(--accent-soft); border-color: var(--accent-line);
  color: var(--accent); font-weight: 700;
}
.seg [aria-checked="true"]:hover { color: var(--accent-hover); }
.seg button:not([aria-checked="true"]):hover { color: var(--text); background: var(--surface-raised); }

/* fields */
.field { display: grid; gap: 6px; min-width: 0; }
.field > label { font-weight: 700; font-size: 0.9375rem; }
.field .hint { color: var(--text-muted); font-size: 0.875rem; }
input[type="text"], input[type="email"], select, textarea {
  appearance: none; width: 100%;
  background: var(--surface-raised); color: var(--text);
  border: 1px solid var(--line-strong); border-radius: var(--radius-control);
  padding: 12px 14px; min-height: 48px; font: inherit;
}
textarea { min-height: 140px; resize: vertical; }
input::placeholder, textarea::placeholder { color: #8d7c6c; }
input:focus-visible, select:focus-visible, textarea:focus-visible { border-color: var(--accent); outline: 2px solid var(--accent); outline-offset: 1px; }
select { background-image: linear-gradient(45deg, transparent 50%, var(--text-muted) 50%), linear-gradient(135deg, var(--text-muted) 50%, transparent 50%); background-position: calc(100% - 18px) 55%, calc(100% - 13px) 55%; background-size: 5px 5px; background-repeat: no-repeat; padding-right: 36px; }
.note-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 480px) { .note-row { grid-template-columns: 1fr; } }

/* file picker */
.file-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.file-button {
  display: inline-flex; align-items: center; gap: 8px;
  min-height: 48px; padding: 10px 18px;
  border: 1px dashed var(--line-strong); border-radius: var(--radius-control);
  background: var(--surface-raised); color: var(--text);
  font-weight: 700; cursor: pointer;
}
.file-button:hover { border-color: var(--accent); color: var(--accent-hover); }
.file-name { color: var(--text-muted); font-size: 0.9375rem; overflow-wrap: anywhere; }

/* primary action */
.tool-primary {
  appearance: none; border: none; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  width: 100%; min-height: 54px; padding: 12px 22px;
  background: var(--accent); color: var(--on-accent);
  border-radius: var(--radius-control);
  font: inherit; font-weight: 700; font-size: 1.0625rem;
}
.tool-primary:hover { background: var(--accent-hover); }
.tool-primary:active { background: var(--accent-active); }
.tool-primary[aria-disabled="true"] {
  background: var(--accent); color: var(--on-accent);
  opacity: 0.55; cursor: not-allowed;
}
.tool-primary.working { cursor: progress; }
.quiet-link { background: none; border: none; padding: 4px 2px; min-height: 24px; color: var(--text-muted); font: inherit; font-size: 0.9375rem; text-decoration: underline; cursor: pointer; text-align: left; }
.quiet-link:hover { color: var(--text); }
.quiet-actions { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; }

/* live listening state */
.live-panel { display: grid; gap: 10px; }
.live-readout { display: flex; gap: 22px; flex-wrap: wrap; }
.live-readout .cell { display: grid; gap: 2px; }
.live-readout .cell .k { font-size: 0.8125rem; color: var(--text-muted); }
.live-readout .cell .v { font-family: var(--font-display); font-size: 1.7rem; line-height: 1.1; min-height: 1.2em; }
.pulse { display: inline-block; width: 10px; height: 10px; border-radius: 999px; background: var(--sage); animation: kb-pulse 1.4s ease-in-out infinite; }
@keyframes kb-pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }

/* result bay */
.result-bay { display: grid; gap: 16px; align-content: start; }
.result-figures { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.result-figures .cell { display: grid; gap: 2px; min-width: 0; }
.result-figures .k { font-size: 0.8125rem; color: var(--text-muted); }
.result-figures .v { font-family: var(--font-display); font-size: clamp(1.9rem, 4vw, 2.5rem); line-height: 1.05; }
.result-line { display: grid; gap: 2px; }
.result-line .v { font-family: var(--font-display); font-size: 1.45rem; line-height: 1.15; }
.result-hedge { color: var(--text-muted); font-size: 0.875rem; }
.result-arrive { animation: rise-in 0.35s ease-out both; }
@keyframes rise-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

/* states and messages */
.alert {
  display: grid; gap: 8px;
  border: 1px solid var(--accent-line); border-left-width: 3px;
  background: var(--accent-soft);
  border-radius: var(--radius-control);
  padding: 14px 16px;
}
.alert .title { font-weight: 700; }
.alert p { margin: 0; color: var(--text-muted); }
.alert.error { border-color: rgba(233, 152, 127, 0.5); background: rgba(233, 152, 127, 0.1); }
.alert.error .title { color: var(--bad); }
.progress-line { display: grid; gap: 8px; }
.progress-track { height: 8px; border-radius: 999px; background: var(--surface-raised); overflow: hidden; }
.progress-fill { height: 100%; background: var(--accent); border-radius: 999px; transition: width 0.3s ease; }
[role="progressbar"] { font-size: 0.9375rem; color: var(--text-muted); }

/* more options */
details.more { border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface-raised); }
details.more > summary { cursor: pointer; list-style: none; padding: 12px 16px; color: var(--text-muted); font-size: 0.9375rem; min-height: 44px; display: flex; align-items: center; }
details.more > summary::-webkit-details-marker { display: none; }
details.more > summary::before { content: "▸"; margin-right: 8px; color: var(--accent); }
details.more[open] > summary::before { content: "▾"; }
details.more > .more-body { padding: 4px 16px 16px; display: grid; gap: 12px; }

/* dropzone */
.dropzone {
  display: grid; gap: 8px; place-items: center;
  border: 1.5px dashed var(--line-strong); border-radius: var(--radius-control);
  padding: 26px 18px; text-align: center; background: var(--surface-raised);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.dropzone.dragover { border-color: var(--accent); background: var(--accent-soft); }

/* ---------- paywall cards (site look for the platform cards) ---------- */
[data-shipsite-paywall] {
  background: var(--surface-raised) !important;
  border: 1px solid var(--accent-line) !important;
  border-radius: var(--radius) !important;
  box-shadow: none !important;
  padding: 22px !important;
  color: var(--text);
}
[data-shipsite-paywall] h2, [data-shipsite-paywall] h3 { font-family: var(--font-display); font-weight: 400; font-size: 1.5rem; margin: 0 0 10px; }
[data-shipsite-paywall] ul { margin: 0 0 14px; padding-left: 20px; text-align: left; color: var(--text-muted); }
[data-shipsite-paywall] li { margin-bottom: 4px; }
[data-shipsite-paywall] a[href*="/api/pay/checkout"], [data-shipsite-paywall] button[data-shipsite-cta] {
  display: flex !important; align-items: center; justify-content: center;
  width: 100%; min-height: 52px; padding: 12px 20px;
  background: var(--accent) !important; color: var(--on-accent) !important;
  border-radius: var(--radius-control) !important; border: none !important;
  font-weight: 700 !important; font-size: 1.0625rem !important; text-decoration: none !important;
  text-align: center;
}
[data-shipsite-paywall] a[href*="/api/pay/checkout"]:hover { background: var(--accent-hover) !important; }
[data-shipsite-paywall] p { color: var(--text-muted); font-size: 0.875rem; }

/* ---------- the range tools (mic test + calculator) ---------- */
.vt-stage {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: clip;
}
.vt-head { padding: 20px 24px 0; }
.kb { margin: 0; }
.kb-keys { display: flex; gap: 2px; align-items: flex-end; height: 54px; }
.kb-keys .k { flex: 1 1 0; min-width: 0; min-height: 24px; border-radius: 3px 3px 0 0; background: var(--surface-raised); }
.kb-keys .k.black { flex: 0.62 1 0; min-height: 36px; background: #14100d; border: 1px solid var(--line); border-bottom: 0; }
.kb-keys .k[data-lit] { background: var(--accent); border-color: transparent; }
.kb-keys .k[data-lit="comfort"] { background: var(--sage); }
.kb-keys .k[data-live] { background: var(--accent-hover); }
.kb-oct { display: flex; justify-content: space-between; padding: 5px 2px 0; color: var(--text-muted); font-size: 0.75rem; }
.vt-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.vt-part { padding: 26px 30px 30px; min-width: 0; }
.vt-part.result-side { border-left: 1px solid var(--line); display: grid; gap: 14px; align-content: start; }
.control-label { margin: 0 0 10px; color: var(--text-muted); font-size: 0.9375rem; }
.mic-instruct { margin: 14px 0 0; color: var(--text); }
.mode-field { margin-bottom: 6px; }
.field-select,
.note-field input {
  width: 100%; min-height: 48px; padding: 10px 14px;
  border-radius: var(--radius-control); border: 1px solid var(--line-strong);
  background: var(--surface-raised); color: var(--text); font: inherit;
}
.field-select {
  appearance: none; padding-right: 40px; cursor: pointer;
  background: var(--surface-raised) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9' viewBox='0 0 14 9'%3E%3Cpath d='M1 1l6 6 6-6' fill='none' stroke='%23b9a99a' stroke-width='2'/%3E%3C/svg%3E") no-repeat right 14px center;
}
.field-select:hover, .note-field input:hover { border-color: #6b573f; }
.field-select:focus-visible, .note-field input:focus-visible, .tool-primary:focus-visible, .quiet-link:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.note-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 16px 0 0; padding: 0; border: 0; }
.note-field { display: grid; gap: 6px; }
.note-field label { color: var(--text-muted); font-size: 0.875rem; }
.tool-primary {
  margin-top: 18px; width: 100%; min-height: 52px; padding: 12px 26px;
  border: 0; border-radius: var(--radius-control); cursor: pointer;
  background: var(--accent); color: var(--on-accent);
  font: 700 1.0625rem/1.25 var(--font-text); text-align: center;
  transition: background 0.15s ease;
}
.tool-primary:hover { background: var(--accent-hover); }
.tool-primary:active { background: var(--accent-active); }
.tool-primary[aria-disabled="true"] { opacity: 0.45; cursor: not-allowed; }
.tool-primary[aria-disabled="true"]:hover { background: var(--accent); }
.tool-primary .lbl { display: none; }
[data-mode="mic"][data-state="ready"] .lbl-mic-start,
[data-mode="mic"][data-state="error"] .lbl-mic-start { display: inline; }
[data-mode="mic"][data-state="listening"] .lbl-mic-stop { display: inline; }
[data-mode="upload"][data-state="ready"][data-hasfile="no"] .lbl-up-notready,
[data-mode="upload"][data-state="error"][data-hasfile="no"] .lbl-up-notready { display: inline; }
[data-mode="upload"][data-state="ready"][data-hasfile="yes"] .lbl-up-ready,
[data-mode="upload"][data-state="error"][data-hasfile="yes"] .lbl-up-ready { display: inline; }
[data-mode="upload"][data-state="analysing"] .lbl-up-working { display: inline; }
[data-mode="manual"][data-state="ready"][data-notes="partial"] .lbl-man-notready,
[data-mode="manual"][data-state="error"][data-notes="partial"] .lbl-man-notready { display: inline; }
[data-mode="manual"][data-state="ready"][data-notes="full"] .lbl-man-ready,
[data-mode="manual"][data-state="error"][data-notes="full"] .lbl-man-ready { display: inline; }
[data-mode="upload"][data-state="analysing"] .lbl-up-working { display: inline; }
[data-state="result"] .lbl-again { display: inline; }
.privacy-line { margin: 12px 0 0; color: var(--text-muted); font-size: 0.875rem; }
.drop-file { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.drop-hint { color: var(--text-muted); font-size: 0.875rem; margin: 0; }
.dropzone .btn-secondary { min-height: 44px; }
.quiet-link {
  display: inline-flex; align-items: center; padding: 6px 2px;
  background: none; border: 0; cursor: pointer; font: inherit;
  color: var(--accent); text-decoration: underline; text-underline-offset: 3px; text-align: left;
}
.quiet-link:hover { color: var(--accent-hover); }
.alert-links { display: flex; gap: 16px; flex-wrap: wrap; }
.alert-links .quiet-link { padding: 6px 0; }
.live-panel { display: grid; gap: 8px; animation: rise-in 0.35s ease-out both; }
.live-note { margin: 0; font-family: var(--font-display); font-size: 1.55rem; line-height: 1.15; }
.live-status { margin: 0; color: var(--text-muted); }
.live-bound { margin: 0; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.result-label { margin: 0; color: var(--text-muted); font-size: 0.9375rem; }
.result-bay .result-figures { margin: 10px 0 12px; }
.result-bay .range-sub { margin: 0 0 14px; color: var(--text-muted); }
.result-bay .vt-line { margin: 0 0 8px; }
.result-bay .vt-line strong { color: var(--sage); font-weight: 600; }
.result-actions { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 14px; }
.compare-panel { border-top: 1px solid var(--line); padding-top: 14px; display: grid; gap: 10px; animation: rise-in 0.3s ease-out both; }
.compare-panel .compare-intro { margin: 0; color: var(--text-muted); font-size: 0.875rem; }
.compare-panel td a { color: var(--accent); }
@media (max-width: 920px) {
  /* The native picker owns the complete row, including the visible label. */
  .mode-field { display: grid; align-items: center; }
  .mode-field > * { grid-area: 1 / 1; }
  .mode-field .control-label { z-index: 1; pointer-events: none; margin: 0; padding-inline-start: 14px; }
  .mode-field .field-select { padding-inline-start: 5.5em; }
  .vt-stage[data-mode="mic"][data-state="ready"] .vt-part:not(.result-side) { display: flex; flex-direction: column; }
  .vt-stage[data-mode="mic"][data-state="ready"] .capability-actions { order: -1; }
  .vt-stage[data-mode="mic"][data-state="ready"] .tool-primary { margin: 0 0 14px; }
  .vt-body { grid-template-columns: 1fr; }
  .vt-part { padding: 22px 18px 24px; }
  .vt-part.result-side { border-left: 0; border-top: 1px solid var(--line); }
  .vt-head { padding: 16px 16px 0; }
}

/* ---------- misc ---------- */
.cta-row { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 48px; padding: 10px 22px;
  border-radius: var(--radius-control);
  font-weight: 700; text-decoration: none; cursor: pointer;
  border: 1px solid transparent; font: inherit;
}
.btn-primary { background: var(--accent); color: var(--on-accent); }
.btn-primary:hover { background: var(--accent-hover); }
.btn-primary:active { background: var(--accent-active); }
.btn-secondary { background: transparent; color: var(--text); border-color: var(--line-strong); }
.btn-secondary:hover { border-color: var(--accent); color: var(--accent-hover); }
.figure-frame img { display: block; width: 100%; height: auto; border-radius: var(--radius-control); border: 1px solid var(--line); }
figure { margin: 0; }
figcaption { color: var(--text-muted); font-size: 0.9375rem; margin-top: 10px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  .result-arrive { animation: none; }
  .pulse { animation: none; }
  * { transition-duration: 0.01ms !important; }
}
`;
