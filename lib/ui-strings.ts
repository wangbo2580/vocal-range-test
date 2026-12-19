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
  // -- shared chrome ---------------------------------------------------------
  skipToContent: "Skip to content",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  navContact: "Contact",

  // -- vocal range test (mic / upload / manual) ------------------------------
  testWithLabel: "Test with",
  modeMic: "Microphone",
  modeUpload: "A recording file",
  modeManual: "Two note names",
  toolPrivacyLine: "Everything runs in this browser tab — audio and files never leave your device.",
  toolAriaLabel: "Vocal range test",

  micInstruct: "Hold your lowest note, then slide to your highest. Held notes count; squeaks don't.",
  micWhy: "Your browser will ask for microphone access so the test can hear your lowest and highest notes. Nothing is uploaded, and you can decline.",
  startMic: "Start microphone",
  stopMic: "Stop",
  testAgain: "Test again",
  listeningLine: "Listening… hold each note steady; press again to stop.",
  liveNow: "Now singing {note} ({hz} Hz)",
  liveNowNoHz: "Now singing {note}",
  liveNothingYet: "Sing any note to begin",
  liveLowest: "Lowest so far: {note}",
  liveHighest: "Highest so far: {note}",
  micUnsupported: "Microphone access is not available in this browser.",
  micDenied: "Microphone permission was denied or unavailable.",
  micDeniedFallback: "Mic unavailable. Upload a recording of you singing, or enter two notes below — the test finishes either way.",
  noNotesHeld: "No steady notes came through — hold each note for about two seconds, then try again.",

  uploadHeading: "Upload a recording instead",
  uploadHint: "WAV, MP3, M4A, OGG or FLAC, up to {limit} — analysed on your device, never uploaded.",
  chooseRecording: "Choose a recording",
  fallbackSummary: "No microphone, or it's blocked? Use a recording or type two notes",
  dropFormats: "MP3, M4A, WAV or OGG — decoded on your device, never uploaded.",
  analyseRecording: "Analyse recording",
  analyseNotReady: "Choose a recording first",
  analysing: "Analysing {name}…",
  stageRead: "Reading audio",
  stageTrack: "Tracking sustained notes",
  uploadCapped: "The recording is long — the first {analysed} are analysed.",
  uploadTooLarge: "This file is over {limit}. Trim it or pick a smaller one.",
  uploadUndecodable: "That file didn't decode as audio. Upload a real audio file, such as an mp3, m4a, wav or ogg recording.",

  manualHeading: "No mic handy? Enter two notes by hand.",
  lowestNoteLabel: "Lowest note",
  highestNoteLabel: "Highest note",
  placeholderLow: "e.g. C3",
  placeholderHigh: "e.g. G4",
  computeRange: "Compute range",
  enterBothNotes: "Enter both notes",
  manualCta: "Enter two notes by hand",
  uploadCta: "Upload a recording",
  errorNotANote: "“{raw}” is not a note name — try C3, F#4 or Bb2.",
  errorInverted: "The highest note must be above the lowest note.",

  resultHeading: "Your vocal range",
  resultBayLabel: "Result",
  resultEmpty: "Your notes will appear here once the test has heard you.",
  spanLabel: "Total range",
  voiceTypeLabel: "Voice type",
  voiceTypeLine: "Closest by range: {type} — a guide, not a teacher’s verdict.",
  comfortLabel: "Comfortable zone",
  comfortSuffix: "tessitura",
  passaggioLabel: "Passaggio hint",
  passaggioLine: "the flip points for that type usually sit near {primo}, then {secondo} — landmarks, not walls; technique moves them.",
  notesSungLine: "Notes sung: {low} → {high} ({count} notes)",
  downloadCard: "Download result card",
  compareSingers: "Compare with famous singers",
  compareIntro: "Documented spans from published profiles; an individual voice moves day to day.",
  moreOptions: "More options",
  tuningLabel: "Tuning reference",
  tuning440: "A4 = 440 Hz (standard)",
  tuning432: "A4 = 432 Hz",
  tuning442: "A4 = 442 Hz",

  // -- vocal range calculator ------------------------------------------------
  calcInstruct: "Enter the two notes — from a piano, a tuner or an earlier test result.",
  calcCompute: "Work out my range",
  calcAria: "Vocal range calculator",
  calcPrivacyLine: "The two notes are computed entirely in your browser — nothing is sent anywhere.",

  // -- contact form ------------------------------------------------------------
  contactEmailLabel: "Your email",
  contactMessageLabel: "Message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStored: "Thanks — your message arrived. We usually reply within two business days.",
  contactError: "That didn’t go through. Please try again in a moment.",
  contactEmailInvalid: "Enter an email address we can reply to.",

  // -- paywall moments (the result moment; the test is instant for everyone,
  //    so there is no wait offer and no free limit inside the tools) ---------
  paywallTitle: "Train the range you just measured",
  paywallBullet1: "Guided practice sessions tuned to your range",
  paywallBullet2: "90 sessions a month, with live pitch feedback",
  paywallBullet3: "Your baseline saved and tracked over time",
  paywallSecondary: "Prefer one payment? The Range Program, $19 — compare plans",
  checkoutUnavailable:
    "Payments aren’t available right now. Nothing was charged.",
  checkoutNotSetUp:
    "Payments aren’t fully set up on our side yet. Nothing was charged. Please try again later.",
  checkoutStoreNotApproved:
    "Online payment isn’t switched on for this site yet: our payment provider is still approving our store. Nothing was charged. You can contact us to arrange payment another way.",
  checkoutNetwork:
    "The payment provider didn’t answer just now. Nothing was charged. Please try again in a moment.",
  checkoutSignIn:
    "Please sign in and try again. Nothing was charged.",
  checkoutUnknownPlan:
    "That plan isn’t on sale at the moment. Nothing was charged. Choose one of the plans on this page.",
  compareColSinger: "Singer",
  compareColSpan: "Documented span",
  compareColFit: "Against yours",
  compareCovers: "covers your range",
  compareOverlaps: "overlaps your range",
  compareOutside: "sits outside your range",
  analysingButton: "Analysing…",
  analysingProgress: "Analysing — {pct}% heard",
  cappedNote: "The first {limit} seconds are analysed — the extremes usually show by then.",
  playClip: "Play the recording",
  pauseClip: "Pause",
  noRecording: "No recording to play",
  noRecordingHint: "This run had no recording — nothing was captured to play back.",

  // -- page labels ----------------------------------------------------------
  faqTitle: "Frequently asked questions",
  billingMonthly: "Monthly",
  billingAnnual: "Annual",
  billingSave: "save 18% vs monthly",
  billingLegend: "Billing period",
  plansAria: "Plans and prices",
  planBadge: "Recommended",
  refundNote: "Subscriptions cancel anytime — [refund & cancellation policy](/refund-policy/).",
  manageBilling: "Manage or cancel your subscription (billing portal)",
  pricingClosingTitle: "Start with the free test",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.errorNotANote, { raw: "Q7" }). */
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
