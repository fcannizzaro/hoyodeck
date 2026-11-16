import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { HoyolabClient } from "../src/api/hoyolab/client";
import { ZZZController } from "../src/services/game-controllers/zzz-controller";

vi.mock("@elgato/streamdeck", () => ({ default: { logger: { warn: vi.fn() } } }));
vi.mock("../src/utils/debug", () => ({ debug: { log: vi.fn() } }));
const auth = {
  ltoken_v2: "synthetic-token",
  ltuid_v2: "123",
  ltmid_v2: "synthetic-mid",
  cookie_token_v2: "synthetic-cookie",
  account_mid_v2: "synthetic-mid",
  account_id_v2: "123",
};
const annihilation = { unlock: true, list: [{ star: 3 }, { star: 2 }], refresh_time: 172800 };
const threshold = {
  void_front_id: 12,
  end_ts_over_42_days: false,
  end_ts: 12,
  has_ending_record: true,
  total_score: 123456,
};
const lostVoid = { unlock: true, refresh_time: "86400", abyss_duty: { cur_duty: 2, max_duty: 3 } };
const cases = [
  {
    method: "getZZZAnnihilationSimulacrum",
    path: "holo_boss_detail",
    data: annihilation,
    days: 2,
    schedule: true,
  },
  {
    method: "getZZZThresholdSimulation",
    path: "void_front_battle_period_abstract_info",
    data: { void_front_battle_abstract_info_brief: threshold },
    days: 12,
    schedule: true,
  },
  {
    method: "getZZZLostVoidSummary",
    path: "abysss2_abstract",
    data: lostVoid,
    days: 1,
    schedule: false,
  },
] as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-16T12:00:00Z"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test.each(cases)(
  "$method uses the upstream endpoint and anchors its reset duration",
  async ({ method, path, data, days, schedule }) => {
    const fetcher = vi.fn(async (_url: string, _options: RequestInit) =>
      Response.json({ retcode: 0, data }),
    );
    vi.stubGlobal("fetch", fetcher);
    const response = await new HoyolabClient(auth)[method]("1001234567");
    expect(response.endMs).toBe(Date.now() + days * 86400000);
    const url = new URL(fetcher.mock.calls[0]![0]);
    expect(url.origin).toBe("https://sg-act-public-api.hoyolab.com");
    expect(url.pathname).toBe(`/event/game_record_zzz/api/zzz/${path}`);
    expect(url.searchParams.get("uid")).toBe("1001234567");
    expect(url.searchParams.get("region")).toBe("prod_gf_us");
    expect(url.searchParams.has("role_id")).toBe(false);
    expect(url.searchParams.get("schedule_type")).toBe(schedule ? "1" : null);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3600000);
    expect(response.endMs).toBe(Date.now() - 3600000 + days * 86400000);
  },
);

test.each(cases)(
  "$method supports CN routing and discovered server",
  async ({ method, data, path }) => {
    const fetcher = vi.fn(async (_url: string, _options: RequestInit) =>
      Response.json({ retcode: 0, data }),
    );
    vi.stubGlobal("fetch", fetcher);
    await new HoyolabClient(auth, "cn", {
      zzz: [{ uid: "100123456", nickname: "Synthetic", region: "prod_gf_cn" }],
    })[method]("100123456");
    const [url, options] = fetcher.mock.calls[0]!;
    expect(new URL(url).origin).toBe("https://api-takumi-record.mihoyo.com");
    expect(new URL(url).pathname.endsWith(path)).toBe(true);
    expect(new URL(url).searchParams.get("region")).toBe("prod_gf_cn");
    expect(new Headers(options.headers).has("DS")).toBe(true);
  },
);

test("does not invent an exact reset for Threshold countdowns capped at over 42 days", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        retcode: 0,
        data: {
          void_front_battle_abstract_info_brief: {
            ...threshold,
            end_ts_over_42_days: true,
            end_ts: 42,
          },
        },
      }),
    ),
  );
  expect(
    (await new HoyolabClient(auth).getZZZThresholdSimulation("1001234567")).endMs,
  ).toBeUndefined();
});

test.each([
  { method: "getZZZAnnihilationSimulacrum", data: { ...annihilation, unlock: false } },
  { method: "getZZZLostVoidSummary", data: { ...lostVoid, unlock: false } },
  {
    method: "getZZZThresholdSimulation",
    data: { void_front_battle_abstract_info_brief: { ...threshold, void_front_id: 0 } },
  },
] as const)("does not give locked content a reset deadline: $method", async ({ method, data }) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ retcode: 0, data })),
  );
  expect((await new HoyolabClient(auth)[method]("1001234567")).endMs).toBeUndefined();
});

test("rejects malformed challenge data instead of manufacturing progress", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ retcode: 0, data: { unlock: true, list: [{ star: -1 }], refresh_time: 1 } }),
    ),
  );
  await expect(
    new HoyolabClient(auth).getZZZAnnihilationSimulacrum("1001234567"),
  ).rejects.toBeInstanceOf(Error);
});

test("the controller fetches requested modes independently and tolerates partial failure", async () => {
  const client = new HoyolabClient(auth);
  vi.spyOn(client, "getZZZAnnihilationSimulacrum").mockResolvedValue(annihilation);
  vi.spyOn(client, "getZZZThresholdSimulation").mockRejectedValue(
    new Error("Synthetic unavailable"),
  );
  vi.spyOn(client, "getZZZLostVoidSummary").mockResolvedValue({ ...lostVoid, refresh_time: 86400 });
  vi.spyOn(client, "getZZZDailyNote");
  const results = await new ZZZController().fetchAll(client, "1001234567", [
    "zzz:annihilation-simulacrum",
    "zzz:threshold-simulation",
    "zzz:lost-void",
  ]);
  expect(results.get("zzz:annihilation-simulacrum")?.status).toBe("ok");
  expect(results.get("zzz:threshold-simulation")?.status).toBe("error");
  expect(results.get("zzz:lost-void")?.status).toBe("ok");
  expect(client.getZZZDailyNote).not.toHaveBeenCalled();
});
