// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipToTool: "Skip to the range test",
  menuLabel: "Menu",
  brandName: "Vocal Range Test",
  // tool card
  toolAriaLabel: "Vocal range test",
  toolHint: "Sing from your lowest note up to your highest, holding each note a second or two. Your range lights up on the keys.",
  keyboardAria: "Piano keyboard from C2 to C6; notes you hold light up",
  trustLine: "Your voice never leaves your device — the test runs in your browser and nothing is uploaded.",
  startNotReady: "Add your microphone to start",
  startReady: "Start the test",
  startStop: "Stop and see my range",
  manualLink: "Already know your notes? Enter them by hand",
  micDenied: "No microphone access. Enter two notes by hand below — the range comes out the same, or upload a recording instead.",
  tooFewNotes: "Enter two notes to get a range: hold each note for a second or two, or enter your notes by hand below.",
  listening: "Listening — hold each note for a second so it counts. Press “Stop and see my range” when you have sung your full range.",
  autoStop: "We heard a pause, so we pressed “Stop and see my range” for you.",
  oneNoteHint: "No microphone range yet — one note is a start, not a range. Enter two notes by hand below to set both ends, or upload a recording instead.",
  uploadLabel: "No microphone, or rather not sing live? Choose a recording of you holding notes and we analyze it the same way.",
  uploadNone: "No file chosen",
  analyzeRecording: "Analyze recording",
  invertedNotes: "Your highest note must be above the lowest note — check the two selects and try again.",
  exampleLabel: "Try the example recording",
  exampleCredit: "Example: the Gettysburg Address, read by a LibriVox volunteer (public domain)",
  analyzing: "Listening through your recording…",
  recordingNoNotes: "We could not find any held notes in that recording. Try a clip with sustained singing, or enter your notes by hand below.",
  recordingFailed: "That file could not be decoded as audio. Try a WAV or MP3 recording, or enter your notes by hand below.",
  lowestNoteLabel: "Lowest note",
  highestNoteLabel: "Highest note",
  computeRange: "Compute range",
  swapped: "Your highest note was below your lowest, so we swapped them.",
  resultLowest: "Lowest note",
  resultHighest: "Highest note",
  resultSemitones: "Semitones",
  resultOctaves: "Octaves",
  vtypeLead: "Closest by range",
  vtypeNote: " — a voice-type estimate: your range overlaps this band clearly more than its neighbours. A short test is a hint, not a teacher's verdict.",
  downloadCard: "Download result card",
  copyLink: "Copy result link",
  copied: "Copied — the link scrolls back to your result.",
  cardTitle: "My vocal range",
  cardFooter: "vocalrangetest.test",
  // pricing page
  recommendedNote: "Recommended",
  proCta: "Start Pro",
  yearlyCta: "Choose yearly",
  passCta: "Buy the pass",
  freeCta: "Take the free test",
  comingSoon: "Checkout opens when the owner connects payments — take the free test meanwhile.",
  compareHeader: "What changes",
  faqTitle: "Questions about the range test",
  contactSubmit: "Send a message",
  closingTitle: "Find your range now",
  closingLine: "The test is free, runs in your browser, and takes about two minutes.",
  closingAction: "Take the free range test",
  // contact form
  emailLabel: "Your email (for the reply)",
  subjectLabel: "Subject",
  messageLabel: "Your message",
  sendLabel: "Send a message",
  sendingLabel: "Sending…",
  statusSending: "Sending your message…",
  statusStored: "Thanks — your message is stored and we will reply by email.",
  statusError: "Could not store the message. Please try again.",
  statusNetwork: "Could not reach the server. Please try again.",
  subjectResult: "A result that looks wrong",
  subjectBilling: "Plans, billing and refunds",
  subjectPrivacy: "Privacy and deletion requests",
  subjectOther: "Something else",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word. A key left out shows the
 * primary text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
