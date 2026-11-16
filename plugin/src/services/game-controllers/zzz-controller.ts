import type { HoyolabClient } from "@/api/hoyolab/client";
import type { DataType } from "../data-controller.types";
import { BaseGameController } from "./base-game-controller";

/**
 * Zenless Zone Zero data fetcher.
 * Handles: daily notes, challenge modes, Lost Void, gacha calendar, and check-in.
 */
export class ZZZController extends BaseGameController {
  readonly game = "zzz" as const;

  protected getFetchers(client: HoyolabClient, uid: string): Map<DataType, () => Promise<unknown>> {
    return new Map<DataType, () => Promise<unknown>>([
      ["zzz:daily-note", () => client.getZZZDailyNote(uid)],
      ["zzz:shiyu-defense", () => client.getZZZShiyuDefense(uid)],
      ["zzz:deadly-assault", () => client.getZZZDeadlyAssault(uid)],
      ["zzz:annihilation-simulacrum", () => client.getZZZAnnihilationSimulacrum(uid)],
      ["zzz:threshold-simulation", () => client.getZZZThresholdSimulation(uid)],
      ["zzz:lost-void", () => client.getZZZLostVoidSummary(uid)],
      ["zzz:gacha-calendar", () => client.getZZZGachaCalendar(uid)],
      ["zzz:check-in", () => this.fetchCheckIn(client, uid)],
    ]);
  }
}
