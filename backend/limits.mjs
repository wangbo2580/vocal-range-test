// Per-tier limits, the pricing contract's numbers (monetization/1.3): the
// free test is complete on its own; paid tiers meter guided practice sessions
// a month — Practice 90 (monthly or annual billing), Range Program 60 during
// its 30 days. Every tier keeps 20 saved history entries online.
const practice = { guided_sessions_per_month: 90, saved_history_entries: 20 };
export const limits = {
  free: { guided_sessions_per_month: null, saved_history_entries: 20 },
  practice,
  "practice-annual": practice,
  "range-program": { guided_sessions_per_course: 60, saved_history_entries: 20 },
};
