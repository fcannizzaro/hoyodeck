import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import type { GlobalSettings } from "@hoyodeck/shared/types";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  listen: vi.fn(),
  pity: vi.fn(),
  created: vi.fn(),
}));
vi.mock("@elgato/streamdeck", () => ({
  default: {
    settings: { getGlobalSettings: mocks.read, onDidReceiveGlobalSettings: mocks.listen },
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  },
}));
vi.mock("../src/utils/debug", () => ({ debug: { log: vi.fn() } }));
vi.mock("../src/api/hoyolab/client", () => ({
  HoyolabClient: class {
    constructor(auth: unknown) {
      mocks.created(auth);
    }
    getStarRailWarpPity = mocks.pity;
  },
}));

const account = {
  id: "a",
  name: "Synthetic",
  authStatus: "valid" as const,
  uids: { hsr: "600123456" },
  auth: {
    ltoken_v2: "synthetic-ltoken",
    ltuid_v2: "123",
    ltmid_v2: "synthetic-mid",
    cookie_token_v2: "synthetic-old-cookie",
    account_mid_v2: "synthetic-mid",
    account_id_v2: "123",
  },
};
let current: GlobalSettings;

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.useFakeTimers();
  current = { accounts: { a: structuredClone(account) } };
  mocks.read.mockResolvedValue(current);
  mocks.pity.mockResolvedValue(42);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

test("retries subscribed pity with a fresh client when credentials change", async () => {
  const { dataController } = await import("../src/services/data-controller");
  dataController.init();
  await Promise.resolve();
  const listener = vi.fn();
  dataController.register({
    actionId: "dial",
    accountId: "a",
    dataTypes: ["hsr:character-pity"],
    listener,
  });
  await dataController.requestUpdate("a", "hsr");
  expect(mocks.pity).toHaveBeenCalledTimes(1);
  current = {
    accounts: {
      a: { ...account, auth: { ...account.auth, cookie_token_v2: "synthetic-new-cookie" } },
    },
  };
  mocks.listen.mock.lastCall![0]({ settings: current });
  await vi.advanceTimersByTimeAsync(1000);
  expect(mocks.pity).toHaveBeenCalledTimes(2);
  expect(mocks.created.mock.lastCall![0].cookie_token_v2).toBe("synthetic-new-cookie");
  expect(listener.mock.lastCall![0].entry).toMatchObject({ status: "ok", data: 42 });
  dataController.unregister("dial");
});

test("does not trigger a refetch for unrelated settings changes", async () => {
  const { dataController } = await import("../src/services/data-controller");
  dataController.init();
  await Promise.resolve();
  dataController.register({
    actionId: "dial",
    accountId: "a",
    dataTypes: ["hsr:character-pity"],
    listener: vi.fn(),
  });
  mocks.listen.mock.lastCall![0]({ settings: { ...current, disableAnimations: true } });
  await vi.advanceTimersByTimeAsync(1000);
  expect(mocks.pity).not.toHaveBeenCalled();
  dataController.unregister("dial");
});
