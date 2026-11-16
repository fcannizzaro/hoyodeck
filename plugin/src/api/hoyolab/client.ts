import { z } from "zod";
import { randomUUID } from "node:crypto";
import streamDeck from "@elgato/streamdeck";
import type { HoyoAuth } from "./auth";
import { buildCookieString } from "./auth";
import { generateDS, generateCnCheckInDS } from "./ds";
import {
  getApiUrls,
  CN_COMMON_HEADERS,
  COMMON_HEADERS,
  GENSHIN,
  STAR_RAIL,
  ZZZ,
} from "./constants";
import { type ApiResponse, HoyolabApiError, isSuccess } from "../types/common";
import type {
  GenshinDailyNote,
  GenshinSpiralAbyss,
  GenshinActCalendar,
  GenshinImaginariumTheater,
  GenshinStygianOnslaught,
} from "../types/genshin";
import type { CheckInInfo, CheckInRewards, CheckInClaim } from "../types/check-in";
import type {
  StarRailDailyNote,
  StarRailActCalendar,
  StarRailChallenge,
  StarRailChallengePeak,
} from "../types/hsr";
import type {
  ZZZDailyNote,
  ZZZGachaCalendar,
  ZZZShiyuDefense,
  ZZZDeadlyAssault,
  ZZZAnnihilationSimulacrum,
  ZZZThresholdSimulation,
  ZZZLostVoidSummary,
} from "../types/zzz";
import {
  ZZZAnnihilationSimulacrumSchema,
  ZZZThresholdSimulationSchema,
  ZZZLostVoidSummarySchema,
} from "../types/zzz";
import type { GameRecordCardResponse, MiyousheGameRolesResponse } from "../types/game-record";
import { getRegionFromUid } from "@/utils/region";
import type { GameId, HoyoRegion, HoyoAccount } from "@hoyodeck/shared/types";
import { getGameConfig } from "@hoyodeck/shared/games";

interface CheckInRequest {
  baseUrl: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
}

/**
 * HoYoLAB API client
 */
export class HoyolabClient {
  private readonly cookieString: string;
  private readonly deviceId = randomUUID();
  // Event-tool session cookies stay in memory and never enter global settings.
  private readonly warpCookies = new Map<string, string>();
  private warpLogin: Promise<void> | undefined;
  private readonly apiUrls: ReturnType<typeof getApiUrls>;

  constructor(
    auth: HoyoAuth,
    private readonly region: HoyoRegion = "global",
    private readonly roles: HoyoAccount["roles"] = {},
  ) {
    this.cookieString = buildCookieString(auth);
    this.apiUrls = getApiUrls(region);
  }

  private getRoleRegion(uid: string, game: GameId): string {
    return (
      this.roles?.[game]?.find((role) => role.uid === uid)?.region ?? getRegionFromUid(uid, game)
    );
  }

  /**
   * Make an authenticated request to HoYoLAB API
   */
  private async request<T>(
    baseUrl: string,
    endpoint: string,
    options: {
      method?: "GET" | "POST";
      query?: Record<string, string>;
      body?: Record<string, unknown>;
      useDS?: boolean;
      headers?: Record<string, string>;
      warpSession?: boolean;
    } = {},
  ): Promise<T> {
    const { method = "GET", query, body, useDS = true } = options;

    // Build URL with query parameters
    let url = `${baseUrl}${endpoint}`;
    if (query) {
      const params = new URLSearchParams(query);
      url += `?${params.toString()}`;
    }

    // Build headers
    const baseHeaders = this.region === "cn" ? CN_COMMON_HEADERS : COMMON_HEADERS;
    const headers: Record<string, string> = {
      ...baseHeaders,
      Cookie: options.warpSession
        ? [
            this.cookieString,
            ...Array.from(this.warpCookies, ([key, value]) => `${key}=${value}`),
          ].join("; ")
        : this.cookieString,
      ...options.headers,
    };

    if (options.warpSession) {
      headers["x-rpc-lang"] = this.region === "cn" ? "zh-cn" : "en-us";
    }

    if (this.region === "cn" && !options.warpSession) {
      headers["x-rpc-device_id"] = this.deviceId;
    }

    if (useDS) {
      headers.DS = generateDS(this.region, query, body);
    }

    if (body) {
      headers["Content-Type"] = "application/json";
    }

    const requestBody = body
      ? JSON.stringify(
          Object.fromEntries(
            Object.entries(body).sort(([left], [right]) => left.localeCompare(right)),
          ),
        )
      : undefined;

    let httpStatus: number | undefined;
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
      });
      httpStatus = response.status;

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const json = (await response.json()) as ApiResponse<T>;

      if (!isSuccess(json)) {
        throw new HoyolabApiError(json.retcode, json.message);
      }

      if (options.warpSession) {
        for (const cookie of response.headers.getSetCookie()) {
          const pair = cookie.split(";", 1)[0]!;
          const separator = pair.indexOf("=");
          if (separator > 0) {
            this.warpCookies.set(pair.slice(0, separator), pair.slice(separator + 1));
          }
        }
      }
      return json.data;
    } catch (error) {
      // Log routing and error codes only. URLs with queries, bodies, headers,
      // and upstream error messages can contain account data or credentials.
      streamDeck.logger.warn(
        `[HoyolabClient] Request failed ${JSON.stringify({
          region: this.region,
          method,
          endpoint: `${baseUrl}${endpoint}`,
          server: query?.server ?? query?.region ?? body?.server,
          scheduleType: query?.schedule_type,
          httpStatus,
          retcode: error instanceof HoyolabApiError ? error.retcode : undefined,
          errorType: error instanceof Error ? error.name : typeof error,
        })}`,
      );
      throw error;
    }
  }

  /** Add MiYouShe's `/app` path segment for GI/HSR record endpoints. */
  private recordEndpoint(endpoint: string): string {
    if (this.region !== "cn") return endpoint;
    return endpoint
      .replace("/game_record/genshin/", "/game_record/app/genshin/")
      .replace("/game_record/hkrpg/", "/game_record/app/hkrpg/");
  }

  /** Build region-specific daily check-in routing, params, and headers. */
  private getCheckInRequest(game: GameId, uid?: string): CheckInRequest {
    const config = getGameConfig(game);

    if (this.region === "cn") {
      if (!uid) throw new Error("A game UID is required for CN daily check-in");

      return {
        baseUrl: config.cnCheckInBaseUrl,
        path: config.cnCheckInPath,
        query: {
          act_id: config.cnCheckInActId,
          uid,
          region: this.getRoleRegion(uid, game),
        },
        headers: {
          "x-rpc-signgame": config.signGameHeader,
          "x-rpc-app_version": "2.70.1",
          "x-rpc-client_type": "5",
          "x-rpc-sys_version": "12",
          "x-rpc-platform": "android",
          "x-rpc-channel": "miyousheluodi",
          DS: generateCnCheckInDS(),
        },
      };
    }

    return {
      baseUrl: config.checkInBaseUrl,
      path: config.checkInPath,
      query: { act_id: config.checkInActId, lang: "en-us" },
      headers: { "x-rpc-signgame": config.signGameHeader },
    };
  }

  // ============================================
  // Genshin Impact APIs
  // ============================================

  /**
   * Get Genshin daily note (resin, commissions, expeditions, etc.)
   */
  async getGenshinDailyNote(uid: string): Promise<GenshinDailyNote> {
    const region = this.getRoleRegion(uid, "gi");

    const fetchNote = () =>
      this.request<GenshinDailyNote>(
        this.apiUrls.BATTLE_CHRONICLE,
        this.recordEndpoint(GENSHIN.ENDPOINTS.DAILY_NOTE),
        { query: { role_id: uid, server: region } },
      );

    try {
      return await fetchNote();
    } catch (error) {
      if (
        this.region !== "cn" ||
        !(error instanceof HoyolabApiError) ||
        error.retcode !== 10102 ||
        !this.roles?.gi?.some((role) => role.uid === uid)
      ) {
        throw error;
      }

      // MiYouShe requires enabling Real-Time Notes separately from account login.
      await this.request(
        this.apiUrls.BATTLE_CHRONICLE,
        "/game_record/app/card/wapi/changeDataSwitch",
        {
          method: "POST",
          body: { game_id: 2, is_public: true, switch_id: 3 },
        },
      );
      return fetchNote();
    }
  }

  /**
   * Get Genshin Spiral Abyss data
   */
  async getGenshinSpiralAbyss(uid: string, scheduleType: 1 | 2 = 1): Promise<GenshinSpiralAbyss> {
    const region = this.getRoleRegion(uid, "gi");

    return this.request<GenshinSpiralAbyss>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(GENSHIN.ENDPOINTS.SPIRAL_ABYSS),
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: String(scheduleType),
        },
      },
    );
  }

  /**
   * Get Genshin Imaginarium Theater data
   */
  async getGenshinImaginariumTheater(uid: string): Promise<GenshinImaginariumTheater> {
    const region = this.getRoleRegion(uid, "gi");

    return this.request<GenshinImaginariumTheater>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(GENSHIN.ENDPOINTS.ROLE_COMBAT),
      {
        query: {
          role_id: uid,
          server: region,
          need_detail: "false",
        },
      },
    );
  }

  /**
   * Get Genshin Stygian Onslaught data
   */
  async getGenshinStygianOnslaught(uid: string): Promise<GenshinStygianOnslaught> {
    const region = this.getRoleRegion(uid, "gi");

    return this.request<GenshinStygianOnslaught>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(GENSHIN.ENDPOINTS.HARD_CHALLENGE),
      {
        query: {
          role_id: uid,
          server: region,
          need_detail: "true",
        },
      },
    );
  }

  /**
   * Get daily check-in status for any game
   * @param game - The game to check status for
   */
  async getCheckInInfo(game: GameId, uid?: string): Promise<CheckInInfo> {
    const checkIn = this.getCheckInRequest(game, uid);
    return this.request<CheckInInfo>(checkIn.baseUrl, `${checkIn.path}/info`, {
      query: checkIn.query,
      useDS: false,
      headers: checkIn.headers,
    });
  }

  /**
   * Get daily check-in rewards list for any game
   * @param game - The game to get rewards for
   */
  async getCheckInRewards(game: GameId, uid?: string): Promise<CheckInRewards> {
    const checkIn = this.getCheckInRequest(game, uid);
    return this.request<CheckInRewards>(checkIn.baseUrl, `${checkIn.path}/home`, {
      query: checkIn.query,
      useDS: false,
      headers: checkIn.headers,
    });
  }

  /**
   * Claim daily check-in reward for any game
   * @param game - The game to claim reward for
   */
  async claimCheckIn(game: GameId, uid?: string): Promise<CheckInClaim> {
    const checkIn = this.getCheckInRequest(game, uid);
    return this.request<CheckInClaim>(checkIn.baseUrl, `${checkIn.path}/sign`, {
      method: "POST",
      query: checkIn.query,
      useDS: false,
      headers: checkIn.headers,
    });
  }

  /**
   * Get Genshin act calendar (active banner pools, events, etc.)
   */
  async getGenshinActCalendar(uid: string): Promise<GenshinActCalendar> {
    const region = this.getRoleRegion(uid, "gi");

    if (this.region === "cn") {
      return this.request<GenshinActCalendar>(
        this.apiUrls.BATTLE_CHRONICLE,
        "/game_record/app/genshin/api/act_calendar",
        {
          method: "POST",
          body: { role_id: uid, server: region },
        },
      );
    }

    return this.request<GenshinActCalendar>(
      this.apiUrls.CALCULATOR,
      GENSHIN.ENDPOINTS.ACT_CALENDAR,
      {
        method: "POST",
        query: {
          role_id: uid,
          server: region,
        },
        useDS: false,
      },
    );
  }

  // ============================================
  // Honkai: Star Rail APIs
  // ============================================

  /** Obtain the HSR event-tool session, sharing concurrent login attempts. */
  private async loginStarRailWarps(uid: string, staleToken?: string): Promise<void> {
    const token = this.warpCookies.get("e_hkrpg_token");
    if (token && token !== staleToken) return;
    if (this.warpLogin) return this.warpLogin;

    this.warpCookies.clear();
    this.warpLogin = this.request(this.warpBaseUrl, "/common/badge/v1/login/account", {
      method: "POST",
      body: {
        game_biz: this.region === "cn" ? "hkrpg_cn" : "hkrpg_global",
        lang: this.region === "cn" ? "zh-cn" : "en-us",
        region: this.getRoleRegion(uid, "hsr"),
        uid,
      },
      useDS: this.region === "cn",
      warpSession: true,
    })
      .then(() => {
        if (!this.warpCookies.get("e_hkrpg_token")) {
          throw new HoyolabApiError(-100, "HoYoLAB warp login failed. Sign in again.");
        }
      })
      .finally(() => {
        this.warpLogin = undefined;
      });
    return this.warpLogin;
  }

  private get warpBaseUrl(): string {
    return this.region === "cn"
      ? "https://api-takumi.mihoyo.com"
      : "https://sg-act-public-api.hoyolab.com";
  }

  /** Pulls since the last 5-star, separately for normal character and Light Cone warps. */
  async getStarRailWarpPity(uid: string, bannerType: "character" | "lightcone"): Promise<number> {
    await this.loginStarRailWarps(uid);
    const query: Record<string, string> = {
      game_biz: this.region === "cn" ? "hkrpg_cn" : "hkrpg_global",
      region: this.getRoleRegion(uid, "hsr"),
      uid,
      gacha_type: bannerType === "lightcone" ? "GachaType_EquipmentUp" : "GachaType_AvatarUp",
    };
    const seenPages = new Set<string>();
    while (true) {
      const fetchPage = () =>
        this.request<unknown>(this.warpBaseUrl, "/event/rpg_gacha_record/five_star_list", {
          query,
          useDS: this.region === "cn",
          warpSession: true,
        });
      const staleToken = this.warpCookies.get("e_hkrpg_token");
      let response: unknown;
      try {
        response = await fetchPage();
      } catch (error) {
        if (!(error instanceof HoyolabApiError) || error.retcode !== -100) throw error;
        await this.loginStarRailWarps(uid, staleToken);
        response = await fetchPage();
      }
      const page = z
        .object({
          list: z.array(
            z.object({ got_item: z.boolean(), gacha_count: z.number().int().nonnegative() }),
          ),
          has_more: z.boolean(),
          version_id: z.union([z.string(), z.number()]).optional(),
          next_max_id: z.union([z.string(), z.number()]).optional(),
        })
        .parse(response);
      const ongoing = page.list.find((row) => !row.got_item);
      if (ongoing) return ongoing.gacha_count;
      if (!page.has_more) return 0;
      if (page.version_id === undefined || page.next_max_id === undefined) {
        throw new Error("Incomplete HoYoLAB warp pagination");
      }
      const cursor = `${page.version_id}:${page.next_max_id}`;
      if (seenPages.has(cursor)) throw new Error("Repeated HoYoLAB warp page");
      seenPages.add(cursor);
      query.version_id = String(page.version_id);
      query.max_id = String(page.next_max_id);
    }
  }

  /**
   * Get Star Rail daily note (trailblaze power, assignments, etc.)
   */
  async getStarRailDailyNote(uid: string): Promise<StarRailDailyNote> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailDailyNote>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.DAILY_NOTE),
      {
        query: {
          role_id: uid,
          server: region,
        },
      },
    );
  }

  /**
   * Get Star Rail act calendar (active banner pools, events, etc.)
   */
  async getStarRailActCalendar(uid: string): Promise<StarRailActCalendar> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailActCalendar>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.ACT_CALENDAR),
      {
        query: {
          role_id: uid,
          server: region,
        },
      },
    );
  }

  /**
   * Get Star Rail Memory of Chaos data
   */
  async getStarRailMemoryOfChaos(uid: string): Promise<StarRailChallenge> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailChallenge>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.CHALLENGE),
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: "1",
          need_all: "true",
        },
      },
    );
  }

  /**
   * Get Star Rail Pure Fiction data
   */
  async getStarRailPureFiction(uid: string): Promise<StarRailChallenge> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailChallenge>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.CHALLENGE_STORY),
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: "1",
          need_all: "true",
        },
      },
    );
  }

  /**
   * Get Star Rail Apocalyptic Shadow data
   */
  async getStarRailApocalypticShadow(uid: string): Promise<StarRailChallenge> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailChallenge>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.CHALLENGE_BOSS),
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: "1",
          need_all: "true",
        },
      },
    );
  }

  /**
   * Get Star Rail Anomaly Arbitration data
   */
  async getStarRailAnomalyArbitration(uid: string): Promise<StarRailChallengePeak> {
    const region = this.getRoleRegion(uid, "hsr");

    return this.request<StarRailChallengePeak>(
      this.apiUrls.BATTLE_CHRONICLE,
      this.recordEndpoint(STAR_RAIL.ENDPOINTS.CHALLENGE_PEAK),
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: "1",
        },
      },
    );
  }

  // ============================================
  // Zenless Zone Zero APIs
  // ============================================

  /**
   * Get ZZZ daily note (battery, scratch card, etc.)
   */
  async getZZZDailyNote(uid: string): Promise<ZZZDailyNote> {
    const region = this.getRoleRegion(uid, "zzz");

    return this.request<ZZZDailyNote>(this.apiUrls.CALCULATOR, ZZZ.ENDPOINTS.DAILY_NOTE, {
      query: {
        role_id: uid,
        server: region,
      },
    });
  }

  /**
   * Get ZZZ gacha calendar (active signal search banners)
   *
   * Note: This endpoint uses `uid`/`region` query params (not `role_id`/`server`)
   * per the upstream API specification.
   */
  async getZZZGachaCalendar(uid: string): Promise<ZZZGachaCalendar> {
    const region = this.getRoleRegion(uid, "zzz");

    return this.request<ZZZGachaCalendar>(this.apiUrls.CALCULATOR, ZZZ.ENDPOINTS.GACHA_CALENDAR, {
      query: {
        uid,
        region,
      },
    });
  }

  /**
   * Get ZZZ Shiyu Defense data.
   * The raw response wraps the data under a versioned key (hadal_info_v1 or hadal_info_v2).
   */
  async getZZZShiyuDefense(uid: string): Promise<ZZZShiyuDefense> {
    const region = this.getRoleRegion(uid, "zzz");

    const raw = await this.request<Record<string, unknown>>(
      this.apiUrls.CALCULATOR,
      ZZZ.ENDPOINTS.SHIYU_DEFENSE,
      {
        query: {
          role_id: uid,
          server: region,
          schedule_type: "1",
        },
      },
    );

    // Response is wrapped: { hadal_ver: "v1"|"v2", hadal_info_v2: {...}, ... }
    const version = (raw.hadal_ver as string) ?? "v2";
    return raw[`hadal_info_${version}`] as ZZZShiyuDefense;
  }

  /**
   * Get ZZZ Deadly Assault data.
   * This endpoint uses uid/region params (not role_id/server).
   */
  async getZZZDeadlyAssault(uid: string): Promise<ZZZDeadlyAssault> {
    const region = this.getRoleRegion(uid, "zzz");

    return this.request<ZZZDeadlyAssault>(this.apiUrls.CALCULATOR, ZZZ.ENDPOINTS.DEADLY_ASSAULT, {
      query: {
        uid,
        region,
        schedule_type: "1",
      },
    });
  }

  /** Current Annihilation Simulacrum stars and reset window. */
  async getZZZAnnihilationSimulacrum(uid: string): Promise<ZZZAnnihilationSimulacrum> {
    const data = ZZZAnnihilationSimulacrumSchema.parse(
      await this.request<unknown>(this.apiUrls.ZZZ_RECORD, ZZZ.ENDPOINTS.ANNIHILATION_SIMULACRUM, {
        query: { uid, region: this.getRoleRegion(uid, "zzz"), schedule_type: "1" },
      }),
    );
    return {
      ...data,
      endMs:
        data.unlock && data.refresh_time > 0 ? Date.now() + data.refresh_time * 1000 : undefined,
    };
  }

  /** The brief endpoint has everything the key needs, avoiding a second detail request. */
  async getZZZThresholdSimulation(uid: string): Promise<ZZZThresholdSimulation> {
    const response = await this.request<{ void_front_battle_abstract_info_brief: unknown }>(
      this.apiUrls.ZZZ_RECORD,
      ZZZ.ENDPOINTS.THRESHOLD_SIMULATION,
      {
        query: { uid, region: this.getRoleRegion(uid, "zzz"), schedule_type: "1" },
      },
    );
    const data = ZZZThresholdSimulationSchema.parse(response.void_front_battle_abstract_info_brief);
    return {
      ...data,
      endMs:
        data.void_front_id > 0 && !data.end_ts_over_42_days && data.end_ts > 0
          ? Date.now() + data.end_ts * 86400000
          : undefined,
    };
  }

  /** Lost Void bounty commission progress and weekly reset. */
  async getZZZLostVoidSummary(uid: string): Promise<ZZZLostVoidSummary> {
    const data = ZZZLostVoidSummarySchema.parse(
      await this.request<unknown>(this.apiUrls.ZZZ_RECORD, ZZZ.ENDPOINTS.LOST_VOID, {
        query: { uid, region: this.getRoleRegion(uid, "zzz") },
      }),
    );
    return {
      ...data,
      endMs:
        data.unlock && data.refresh_time > 0 ? Date.now() + data.refresh_time * 1000 : undefined,
    };
  }

  // ============================================
  // Account APIs
  // ============================================

  /**
   * Get game record card — lists all linked games with UIDs and nicknames.
   * Uses the HoYoLAB account UID (ltuid_v2), not an in-game UID.
   */
  async getGameRecordCard(_ltuid: string): Promise<GameRecordCardResponse> {
    if (this.region === "cn") {
      const response = await this.request<MiyousheGameRolesResponse>(
        this.apiUrls.ACCOUNT,
        "/binding/api/getUserGameRolesByCookie",
      );
      const gameIds: Record<string, number> = {
        hk4e_cn: 2,
        hkrpg_cn: 6,
        nap_cn: 8,
      };

      return {
        list: response.list
          .filter((role) => gameIds[role.game_biz] !== undefined)
          .map((role) => ({
            has_role: true,
            game_id: gameIds[role.game_biz]!,
            game_role_id: role.game_uid,
            nickname: role.nickname,
            region: role.region,
            level: role.level,
          })),
      };
    }

    const games = ["hk4e_global", "hkrpg_global", "nap_global"];
    const gameIds = [2, 6, 8];
    const responses = await Promise.all(
      games.map((game_biz) =>
        this.request<MiyousheGameRolesResponse>(
          this.apiUrls.ACCOUNT,
          "/binding/api/getUserGameRolesByLtoken",
          { query: { game_biz }, useDS: false },
        ),
      ),
    );
    return {
      list: responses.flatMap((response, index) =>
        response.list.map((role) => ({
          has_role: true,
          game_id: gameIds[index]!,
          game_role_id: role.game_uid,
          nickname: role.nickname,
          region: role.region,
          level: role.level,
        })),
      ),
    };
  }
}
