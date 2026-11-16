import { afterEach, expect, test, vi } from "vite-plus/test";
import { HoyolabClient } from "../src/api/hoyolab/client";

vi.mock("@elgato/streamdeck", () => ({ default: { logger: { warn: vi.fn() } } }));

const auth = {
  ltoken_v2: "synthetic-ltoken",
  ltuid_v2: "123",
  ltmid_v2: "synthetic-mid",
  cookie_token_v2: "synthetic-cookie-token",
  account_mid_v2: "synthetic-mid",
  account_id_v2: "123",
};
const uid = "600123456";
const page = (count = 42) => ({ list: [{ got_item: false, gacha_count: count }], has_more: false });
const ok = (data: unknown) => Response.json({ retcode: 0, data });
const login = (token = "synthetic-badge") =>
  Response.json(
    { retcode: 0, data: {} },
    {
      headers: { "Set-Cookie": `e_hkrpg_token=${token}; Path=/; HttpOnly` },
    },
  );
const expired = () => Response.json({ retcode: -100, message: "synthetic-expired", data: null });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("logs in with account cookies, reads current pity, and reuses the session", async () => {
  const fetcher = vi
    .fn(async (_url: string, _options: RequestInit) => ok(page()))
    .mockResolvedValueOnce(login());
  vi.stubGlobal("fetch", fetcher);
  const client = new HoyolabClient(auth);
  expect(await client.getStarRailWarpPity(uid, "character")).toBe(42);
  expect(await client.getStarRailWarpPity(uid, "lightcone")).toBe(42);
  expect(fetcher).toHaveBeenCalledTimes(3);
  const [loginUrl, options] = fetcher.mock.calls[0]!;
  expect(loginUrl).toBe("https://sg-act-public-api.hoyolab.com/common/badge/v1/login/account");
  expect(JSON.parse(options.body as string)).toEqual({
    game_biz: "hkrpg_global",
    lang: "en-us",
    region: "prod_official_usa",
    uid,
  });
  expect(new Headers(options.headers).get("Cookie")).toContain(
    "cookie_token_v2=synthetic-cookie-token",
  );
  const [url, request] = fetcher.mock.calls[1]!;
  expect(new URL(url).searchParams.get("gacha_type")).toBe("GachaType_AvatarUp");
  expect(new URL(url).searchParams.get("uid")).toBe(uid);
  expect(new Headers(request.headers).get("Cookie")).toContain("e_hkrpg_token=synthetic-badge");
  expect(new Headers(request.headers).has("DS")).toBe(false);
  expect(new URL(fetcher.mock.calls[2]![0]).searchParams.get("gacha_type")).toBe(
    "GachaType_EquipmentUp",
  );
  // Event-tool cookies must never leak into unrelated requests.
  await client.getStarRailDailyNote(uid);
  expect(new Headers(fetcher.mock.calls[3]![1].headers).get("Cookie")).not.toContain(
    "e_hkrpg_token",
  );
});

test("follows version and cursor pagination until it finds the ongoing streak", async () => {
  const fetcher = vi
    .fn(async () => ok(page(7)))
    .mockResolvedValueOnce(login())
    .mockResolvedValueOnce(
      ok({
        list: [{ got_item: true, gacha_count: 80 }],
        has_more: true,
        version_id: 12,
        next_max_id: "9007199254740993",
      }),
    );
  vi.stubGlobal("fetch", fetcher);
  expect(await new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).toBe(7);
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  const params = new URL(calls[2]![0]).searchParams;
  expect(params.get("version_id")).toBe("12");
  expect(params.get("max_id")).toBe("9007199254740993");
});

test.each([
  { list: [] },
  { list: [{ got_item: true, gacha_count: 75 }] },
  { list: [{ got_item: false, gacha_count: 0 }] },
])("returns zero for empty history or zero current pity: %j", async ({ list }) => {
  const fetcher = vi.fn(async () => ok({ list, has_more: false })).mockResolvedValueOnce(login());
  vi.stubGlobal("fetch", fetcher);
  expect(await new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).toBe(0);
});

test("shares login between simultaneous banner requests", async () => {
  const fetcher = vi.fn(async (url: string) => (url.includes("/login/") ? login() : ok(page())));
  vi.stubGlobal("fetch", fetcher);
  const client = new HoyolabClient(auth);
  expect(
    await Promise.all([
      client.getStarRailWarpPity(uid, "character"),
      client.getStarRailWarpPity(uid, "lightcone"),
    ]),
  ).toEqual([42, 42]);
  expect(fetcher.mock.calls.filter(([url]) => url.includes("/login/"))).toHaveLength(1);
});

test("refreshes an expired badge session once, replacing all paired session cookies", async () => {
  const fetcher = vi
    .fn(async () => ok(page(9)))
    .mockResolvedValueOnce(
      Response.json(
        { retcode: 0, data: {} },
        {
          headers: [
            ["Set-Cookie", "e_hkrpg_token=synthetic-old; Path=/"],
            ["Set-Cookie", "SERVERID=synthetic-old-server; Path=/"],
            ["Set-Cookie", "e_lrsag=synthetic-old-risk; Path=/"],
          ],
        },
      ),
    )
    .mockResolvedValueOnce(expired())
    .mockResolvedValueOnce(login("synthetic-new"));
  vi.stubGlobal("fetch", fetcher);
  expect(await new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).toBe(9);
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(new Headers(calls[2]![1].headers).get("Cookie")).not.toMatch(/synthetic-old/);
  expect(new Headers(calls[3]![1].headers).get("Cookie")).toContain("e_hkrpg_token=synthetic-new");
});

test("does not retry indefinitely when the refreshed token is rejected", async () => {
  const fetcher = vi.fn(async (url: string) => (url.includes("/login/") ? login() : expired()));
  vi.stubGlobal("fetch", fetcher);
  await expect(new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).rejects.toMatchObject(
    { retcode: -100 },
  );
  expect(fetcher).toHaveBeenCalledTimes(4);
});

test("reports a failed login without requesting records", async () => {
  const fetcher = vi.fn(async () => expired());
  vi.stubGlobal("fetch", fetcher);
  await expect(new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).rejects.toMatchObject(
    { retcode: -100 },
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("reports a missing badge cookie rather than showing zero pity", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ok({})),
  );
  await expect(new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).rejects.toThrow(
    "Sign in again",
  );
});

test.each([
  { list: [{ got_item: false, gacha_count: -1 }], has_more: false },
  { list: [{ got_item: false, gacha_count: "42" }], has_more: false },
  { list: [], has_more: true },
])("rejects malformed responses instead of displaying an invented count: %j", async (data) => {
  vi.stubGlobal("fetch", vi.fn(async () => ok(data)).mockResolvedValueOnce(login()));
  await expect(
    new HoyolabClient(auth).getStarRailWarpPity(uid, "character"),
  ).rejects.toBeInstanceOf(Error);
});

test("rejects repeating pagination cursors", async () => {
  const fetcher = vi
    .fn(async () => ok({ list: [], has_more: true, version_id: 1, next_max_id: "1" }))
    .mockResolvedValueOnce(login());
  vi.stubGlobal("fetch", fetcher);
  await expect(new HoyolabClient(auth).getStarRailWarpPity(uid, "character")).rejects.toThrow(
    "Repeated",
  );
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test("isolates sessions between accounts", async () => {
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (!url.includes("/login/")) return ok(page());
    return login(
      new Headers(options.headers).get("Cookie")!.includes("account_id_v2=456")
        ? "synthetic-b"
        : "synthetic-a",
    );
  });
  vi.stubGlobal("fetch", fetcher);
  await new HoyolabClient(auth).getStarRailWarpPity(uid, "character");
  await new HoyolabClient({ ...auth, account_id_v2: "456" }).getStarRailWarpPity(
    "700123456",
    "character",
  );
  expect(new Headers(fetcher.mock.calls[1]![1].headers).get("Cookie")).toContain(
    "e_hkrpg_token=synthetic-a",
  );
  expect(new Headers(fetcher.mock.calls[3]![1].headers).get("Cookie")).toContain(
    "e_hkrpg_token=synthetic-b",
  );
});

test("uses CN routing and the linked server, signing requests without a device header", async () => {
  const fetcher = vi
    .fn(async (_url: string, _options: RequestInit) => ok(page()))
    .mockResolvedValueOnce(login());
  vi.stubGlobal("fetch", fetcher);
  const cnUid = "100123456";
  const client = new HoyolabClient(auth, "cn", {
    hsr: [{ uid: cnUid, nickname: "Synthetic", region: "prod_qd_cn" }],
  });
  expect(await client.getStarRailWarpPity(cnUid, "lightcone")).toBe(42);
  for (const [url, options] of fetcher.mock.calls) {
    expect(new URL(url).host).toBe("api-takumi.mihoyo.com");
    expect(new Headers(options.headers).has("DS")).toBe(true);
    expect(new Headers(options.headers).has("x-rpc-device_id")).toBe(false);
  }
  expect(JSON.parse(fetcher.mock.calls[0]![1].body as string)).toMatchObject({
    game_biz: "hkrpg_cn",
    region: "prod_qd_cn",
  });
  expect(new URL(fetcher.mock.calls[1]![0]).searchParams.get("region")).toBe("prod_qd_cn");
});
