const builder = { practice_sessions_per_month: 100, saved_baselines: 12, new_exercise_sets_per_month: 4, saved_local_baselines: 12 };
export const limits = {
  free: { usage_per_month: 500, tests_per_month: 500, saved_local_baselines: 1 },
  pro: builder,
  'pro-annual': builder,
  'pass-30': { practice_sessions_per_month: 120, saved_baselines: 4, saved_local_baselines: 12 },
};
