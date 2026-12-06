import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import type { GlobalSettings } from "@hoyodeck/shared/types";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  open: vi.fn(),
  onClose: vi.fn(),
  runtime: vi.fn(),
  pumpEvents: vi.fn(),
  close: vi.fn(),
  load: vi.fn(),
  cookies: vi.fn(),
  invalidate: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@elgato/streamdeck", () => ({
  default: {
    settings: { onDidReceiveGlobalSettings: mocks.listen },
    logger: { error: vi.fn(), info: vi.fn() },
  },
}));
vi.mock("../src/services/data-controller", () => ({
  dataController: {
    getCachedGlobalSettings: mocks.read,
    writeGlobalSettings: mocks.write,
    invalidateAccount: mocks.invalidate,
    requestUpdate: mocks.refresh,
  },
}));
vi.mock("@nativewindow/webview", () => ({
  ensureRuntime: mocks.runtime,
  pumpEvents: mocks.pumpEvents,
  NativeWindow: class {
    constructor() {
      mocks.open();
    }
    onClose = mocks.onClose;
    onPageLoad() {}
    loadUrl = mocks.load;
    close = mocks.close;
    getCookies = mocks.cookies;
  },
}));

let current: GlobalSettings;
let listener: (event: { settings: GlobalSettings }) => void;
function requestLogin() {
  current = { ...current, pendingLogin: { status: "requested", game: "gi" } };
  listener({ settings: structuredClone(current) });
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.useFakeTimers();
  current = {};
  mocks.cookies.mockReturnValue([]);
  mocks.read.mockImplementation(() => current);
  mocks.write.mockImplementation(async (settings: GlobalSettings) => {
    current = settings;
  });
  const { registerLoginHandler } = await import("../src/services/hoyolab-login");
  registerLoginHandler();
  listener = mocks.listen.mock.calls[0]![0];
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

test("opens one window for repeated requests, including while the window is open", async () => {
  requestLogin();
  requestLogin();
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalled());
  expect(mocks.open).toHaveBeenCalledTimes(1);
  requestLogin();
  await vi.advanceTimersByTimeAsync(0);
  expect(mocks.open).toHaveBeenCalledTimes(1);
  mocks.onClose.mock.calls[0]![0]();
  await vi.advanceTimersByTimeAsync(0);
  requestLogin();
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(2));
});

test("preserves settings edited while the native module loads", async () => {
  requestLogin();
  current = { ...current, disableAnimations: true };
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
  expect(current.disableAnimations).toBe(true);
  expect(current.pendingLogin?.status).toBe("polling");
});

test("allows retry after the native runtime fails to initialize", async () => {
  mocks.runtime.mockImplementationOnce(() => {
    throw new Error("Unavailable");
  });
  requestLogin();
  await vi.waitFor(() => expect(current.pendingLogin?.status).toBe("error"));
  requestLogin();
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
});

test("opens the CN service and preserves its identity", async () => {
  current = {
    pendingLogin: { status: "requested", game: "gi", region: "cn", requestId: "cn-login" },
  };
  listener({ settings: structuredClone(current) });
  await vi.waitFor(() => expect(mocks.load).toHaveBeenCalled());
  expect(mocks.load.mock.calls[0]![0]).toContain("miyoushe.com");
  expect(current.pendingLogin).toMatchObject({ region: "cn", requestId: "cn-login" });
  current = {};
  listener({ settings: current });
  expect(mocks.close).toHaveBeenCalledOnce();
  mocks.onClose.mock.calls[0]![0]();
  expect(mocks.pumpEvents).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(0);
  expect(mocks.pumpEvents).toHaveBeenCalledTimes(process.platform === "darwin" ? 1 : 0);
  expect(current.pendingLogin).toBeUndefined();
});

const auth = {
  ltoken_v2: "synthetic-ltoken",
  ltuid_v2: "123",
  ltmid_v2: "synthetic-mid",
  cookie_token_v2: "synthetic-old-cookie",
  account_mid_v2: "synthetic-mid",
  account_id_v2: "123",
};
function setupAccount() {
  current.accounts = {
    a: { id: "a", name: "Original", auth, authStatus: "invalid", uids: { hsr: "600123456" } },
  };
}
async function openAccountLogin() {
  const { requestAccountLogin } = await import("../src/services/hoyolab-login");
  await requestAccountLogin("a", "hsr");
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledOnce());
}
async function finishAccountLogin(accountId = "123") {
  mocks.cookies.mockReturnValue(
    Object.entries({
      ...auth,
      cookie_token_v2: "synthetic-new-cookie",
      account_id_v2: accountId,
    }).map(([name, value]) => ({ name, value })),
  );
  await vi.advanceTimersByTimeAsync(1000);
  expect(mocks.close).toHaveBeenCalled();
  mocks.onClose.mock.lastCall![0]();
  await vi.advanceTimersByTimeAsync(0);
}

test("requests reauthentication with the selected account's game and region", async () => {
  setupAccount();
  current.accounts!.a!.region = "cn";
  const { requestAccountLogin } = await import("../src/services/hoyolab-login");
  await requestAccountLogin("a", "hsr");
  expect(current.pendingLogin).toMatchObject({
    status: "requested",
    accountId: "a",
    game: "hsr",
    region: "cn",
  });
  expect(current.pendingLogin?.requestId).toEqual(expect.any(String));
});

test("saves refreshed credentials to the existing account without an open property inspector", async () => {
  setupAccount();
  await openAccountLogin();
  expect(current.pendingLogin).toMatchObject({ status: "polling", accountId: "a" });
  current.accounts!.a!.name = "Edited while login was open";
  current.disableAnimations = true;
  await finishAccountLogin();
  expect(current.accounts!.a).toMatchObject({
    name: "Edited while login was open",
    authStatus: "unknown",
    auth: { cookie_token_v2: "synthetic-new-cookie" },
    uids: { hsr: "600123456" },
  });
  expect(current.disableAnimations).toBe(true);
  expect(current.pendingValidation).toBe("a");
  expect(mocks.invalidate).toHaveBeenCalledExactlyOnceWith("a");
  expect(mocks.refresh).toHaveBeenCalledExactlyOnceWith("a", "hsr");
  expect(current.pendingLogin).toBeUndefined();
});

test("does not replace the account when the user signs into a different one", async () => {
  setupAccount();
  await openAccountLogin();
  await finishAccountLogin("456");
  expect(current.accounts!.a!.auth).toEqual(auth);
  expect(current.pendingLogin).toMatchObject({ status: "error", accountId: "a" });
  expect(current.pendingValidation).toBeUndefined();
});

test("does not recreate an account deleted during login", async () => {
  setupAccount();
  await openAccountLogin();
  delete current.accounts!.a;
  await finishAccountLogin();
  expect(current.accounts).toEqual({});
  expect(current.pendingLogin).toBeUndefined();
});

test("preserves an existing login request and ignores deleted accounts", async () => {
  setupAccount();
  const { requestAccountLogin } = await import("../src/services/hoyolab-login");
  current.pendingLogin = { status: "polling", game: "gi", requestId: "other-request" };
  await requestAccountLogin("a", "hsr");
  expect(current.pendingLogin.requestId).toBe("other-request");
  mocks.write.mockClear();
  await requestAccountLogin("missing", "hsr");
  expect(mocks.write).not.toHaveBeenCalled();
});
