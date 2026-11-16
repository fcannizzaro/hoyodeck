import { z } from "zod";

// ============================================
// Daily Note types
// ============================================

export interface ZZZEnergyProgress {
  current: number;
  max: number;
}

export interface ZZZEnergy {
  progress: ZZZEnergyProgress;
  restore: number;
}

export interface ZZZDailyNote {
  energy: ZZZEnergy;
}

// ============================================
// Gacha Calendar (Banner) types
// ============================================

export interface ZZZGachaEventCharacter {
  avatar_id: number;
  avatar_name: string;
  full_name: string;
  rarity: string;
  icon: string;
}

export interface ZZZGachaEventWeapon {
  weapon_id: number;
  rarity: string;
  icon: string;
}

export interface ZZZCharacterGachaEvent {
  gacha_type: string;
  gacha_state: string;
  start_ts: number;
  end_ts: number;
  left_start_ts: number;
  left_end_ts: number;
  version: string;
  avatar_list: ZZZGachaEventCharacter[];
}

export interface ZZZWeaponGachaEvent {
  gacha_type: string;
  gacha_state: string;
  start_ts: number;
  end_ts: number;
  left_start_ts: number;
  left_end_ts: number;
  version: string;
  weapon_list: ZZZGachaEventWeapon[];
}

export interface ZZZGachaCalendar {
  avatar_gacha_schedule_list: ZZZCharacterGachaEvent[];
  weapon_gacha_schedule_list: ZZZWeaponGachaEvent[];
}

// ============================================
// Endgame types
// ============================================

/**
 * Date components used in ZZZ API responses
 */
export interface ZZZDateComponents {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * ZZZ Shiyu Defense (Hadal) response (v2 format)
 */
export interface ZZZShiyuDefense {
  zone_id: number;
  hadal_begin_time: ZZZDateComponents | null;
  hadal_end_time: ZZZDateComponents | null;
  pass_fifth_floor: boolean;
  brief: unknown;
  fitfh_layer_detail: unknown;
  fourth_layer_detail: unknown;
  begin_time: string;
  end_time: string;
}

/**
 * ZZZ Deadly Assault response
 */
export interface ZZZDeadlyAssault {
  start_time: ZZZDateComponents;
  end_time: ZZZDateComponents;
  rank_percent: number;
  list: unknown[];
  has_data: boolean;
  nick_name: string;
  avatar_icon: string;
  total_score: number;
  total_star: number;
  zone_id: number;
  total_max_score: number;
  room_max_score: number;
}

// The record API returns relative reset durations. Anchor them when fetched so
// stale data cannot acquire a new deadline on every render.
const RemainingSecondsSchema = z
  .union([z.number(), z.string()])
  .transform(Number)
  .pipe(z.number().finite().nonnegative());

export const ZZZAnnihilationSimulacrumSchema = z.object({
  unlock: z.boolean(),
  list: z.array(z.object({ star: z.number().int().nonnegative() })),
  refresh_time: RemainingSecondsSchema,
});
export type ZZZAnnihilationSimulacrum = z.infer<typeof ZZZAnnihilationSimulacrumSchema> & {
  endMs?: number;
};

/** Threshold's brief endpoint provides days, capped at over 42, rather than a timestamp. */
export const ZZZThresholdSimulationSchema = z.object({
  void_front_id: z.number().int(),
  end_ts_over_42_days: z.boolean(),
  end_ts: z.number().int().nonnegative(),
  has_ending_record: z.boolean(),
  total_score: z.number().nonnegative(),
});
export type ZZZThresholdSimulation = z.infer<typeof ZZZThresholdSimulationSchema> & {
  endMs?: number;
};

export const ZZZLostVoidSummarySchema = z.object({
  unlock: z.boolean(),
  refresh_time: RemainingSecondsSchema,
  abyss_duty: z.object({
    cur_duty: z.number().int().nonnegative(),
    max_duty: z.number().int().nonnegative(),
  }),
});
export type ZZZLostVoidSummary = z.infer<typeof ZZZLostVoidSummarySchema> & { endMs?: number };
