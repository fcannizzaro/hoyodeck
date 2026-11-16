import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { ReactNode, ReactElement } from "react";
import type { GlobalSettings, WishTrackerSettings } from "@hoyodeck/shared/types";
import type { DataEntry } from "../src/services/data-controller.types";

const mocks = vi.hoisted(() => ({
  settings: {} as WishTrackerSettings,
  globals: {} as GlobalSettings,
  entry: undefined as DataEntry<number> | undefined,
  saveSettings: vi.fn(),
  saveGlobals: vi.fn(),
  refresh: vi.fn(),
  automatic: vi.fn(),
  loginRequired: false,
  rotate: (_event: { ticks: number }) => {},
  press: () => {},
  keyDown: () => {},
  keyUp: () => {},
  touch: (_event: { hold: boolean }) => {},
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useCallback: (callback: unknown) => callback,
  useRef: (value: unknown) => ({ current: value }),
}));
vi.mock("@fcannizzaro/streamdeck-react", () => ({
  defineAction: (action: unknown) => action,
  useSettings: () => [mocks.settings, mocks.saveSettings],
  useGlobalSettings: () => [mocks.globals, mocks.saveGlobals],
  useDialRotate: (callback: typeof mocks.rotate) => {
    mocks.rotate = callback;
  },
  useDialDown: (callback: typeof mocks.press) => {
    mocks.press = callback;
  },
  useTouchTap: (callback: typeof mocks.touch) => {
    mocks.touch = callback;
  },
  useKeyDown: (callback: typeof mocks.keyDown) => {
    mocks.keyDown = callback;
  },
  useKeyUp: (callback: typeof mocks.keyUp) => {
    mocks.keyUp = callback;
  },
  useDialHint: vi.fn(),
  useSpring: (value: number) => ({ value }),
  SpringPresets: { snap: {} },
  cn: (...classes: string[]) => classes.join(" "),
}));
vi.mock("../src/hooks/use-automatic-wish-pity", () => ({
  useAutomaticWishPity: (...args: unknown[]) => {
    mocks.automatic(...args);
    return { entry: mocks.entry, refresh: mocks.refresh, loginRequired: mocks.loginRequired };
  },
}));
vi.mock("../src/hooks/use-local-image-data-uri", () => ({ useLocalImageDataUri: () => "" }));
import { wishTrackerAction } from "../src/actions/common/wish-tracker";

function text(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  const element = node as ReactElement<{ children?: ReactNode }>;
  return text(element.props?.children);
}
function render(variant: "key" | "dial" = "dial") {
  const Component = wishTrackerAction[variant]! as () => ReactElement<{ variant: "key" | "dial" }>;
  const element = Component();
  return text((element.type as (props: typeof element.props) => ReactNode)(element.props));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loginRequired = false;
  mocks.settings = { slots: [{ game: "hsr", accountId: "a", counterMode: "automatic" }] };
  mocks.globals = {
    accounts: {
      a: { id: "a", name: "Synthetic", auth: {}, uids: { hsr: "600123456" }, authStatus: "valid" },
    },
    wishTrackers: { "hsr:character": { pity: 12, guaranteed: false } },
  };
  mocks.entry = { status: "ok", data: 42, fetchedAt: 1 };
});

test("shows automatic pity and preserves manual data for every input gesture", () => {
  expect(render()).toContain("42/90");
  expect(render()).toContain("Character · Auto");
  mocks.rotate({ ticks: 5 });
  mocks.press();
  mocks.touch({ hold: true });
  expect(mocks.refresh).toHaveBeenCalledTimes(2);
  expect(mocks.saveGlobals).not.toHaveBeenCalled();
  expect(mocks.globals.wishTrackers!["hsr:character"]!.pity).toBe(12);
});

test("shows Light Cone pity with its own banner and cap", () => {
  mocks.settings.bannerType = "lightcone";
  expect(render()).toContain("42/80");
  expect(mocks.automatic).toHaveBeenLastCalledWith(mocks.globals.accounts!.a, true, "lightcone");
});

test("keeps manual gestures when automatic mode is turned off", () => {
  mocks.settings.slots![0]!.counterMode = "manual";
  expect(render()).toContain("12/90");
  mocks.rotate({ ticks: 1 });
  expect(mocks.saveGlobals).toHaveBeenLastCalledWith({
    wishTrackers: { "hsr:character": { pity: 13, guaranteed: false } },
  });
  mocks.press();
  expect(mocks.saveGlobals.mock.lastCall![0].wishTrackers["hsr:character"].pity).toBe(22);
  mocks.touch({ hold: true });
  expect(mocks.saveGlobals.mock.lastCall![0].wishTrackers["hsr:character"].pity).toBe(0);
  expect(mocks.refresh).not.toHaveBeenCalled();
});

test.each(["gi", "zzz"] as const)("ignores an automatic setting on %s", (game) => {
  mocks.settings.slots![0]!.game = game;
  expect(render()).not.toContain("Auto");
  expect(mocks.automatic).toHaveBeenLastCalledWith(mocks.globals.accounts!.a, false, "character");
  mocks.press();
  expect(mocks.saveGlobals).toHaveBeenCalled();
});

test("cycles slots and uses the newly selected account", () => {
  mocks.settings.slots!.push({ game: "hsr", accountId: "b", counterMode: "automatic" });
  mocks.globals.accounts!.b = {
    ...mocks.globals.accounts!.a!,
    id: "b",
    uids: { hsr: "700123456" },
  };
  render();
  mocks.touch({ hold: false });
  expect(mocks.saveSettings).toHaveBeenCalledWith({ activeSlot: 1 });
  mocks.settings.activeSlot = 1;
  render();
  expect(mocks.automatic).toHaveBeenLastCalledWith(mocks.globals.accounts!.b, true, "character");
});

test("shows loading and errors without displaying the manual count or a false zero", () => {
  mocks.entry = undefined;
  expect(render()).toContain("Syncing...");
  expect(render()).not.toContain("/90");
  mocks.entry = { status: "error", error: new Error("Synthetic"), fetchedAt: 1 };
  expect(render()).toContain("Sync failed");
  expect(render()).not.toContain("/90");
});

test("requests account selection when the configured account is missing", () => {
  mocks.settings.slots![0]!.accountId = "missing";
  mocks.entry = undefined;
  expect(render()).toContain("Select Account");
});

test("defaults existing slots to manual mode", () => {
  delete mocks.settings.slots![0]!.counterMode;
  expect(render()).toContain("12/90");
  expect(mocks.automatic).toHaveBeenLastCalledWith(mocks.globals.accounts!.a, false, "character");
});

test("shows the sign-in prompt and activates recovery on dial press", () => {
  mocks.loginRequired = true;
  mocks.entry = { status: "error", error: new Error("Synthetic auth failure"), fetchedAt: 1 };
  expect(render()).toContain("Sign in again");
  expect(render()).not.toContain("/90");
  mocks.press();
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(mocks.saveGlobals).not.toHaveBeenCalled();
});

test("key tap increments manual pity and clamps at hard pity", () => {
  mocks.settings.slots![0]!.counterMode = "manual";
  expect(render("key")).toContain("12/90");
  mocks.keyDown();
  mocks.keyUp();
  expect(mocks.saveGlobals.mock.lastCall![0].wishTrackers["hsr:character"].pity).toBe(13);
  mocks.globals.wishTrackers!["hsr:character"]!.pity = 90;
  render("key");
  mocks.keyDown();
  mocks.keyUp();
  expect(mocks.saveGlobals.mock.lastCall![0].wishTrackers["hsr:character"].pity).toBe(90);
});

test("key tap refreshes automatic pity without changing manual data", () => {
  expect(render("key")).toContain("42/90");
  mocks.keyDown();
  mocks.keyUp();
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(mocks.saveGlobals).not.toHaveBeenCalled();
});

test("key hold cycles slots without incrementing or refreshing pity", () => {
  mocks.settings.slots!.push({ game: "gi", accountId: "a" });
  render("key");
  const now = vi.spyOn(Date, "now");
  now.mockReturnValue(1000);
  mocks.keyDown();
  now.mockReturnValue(1500);
  mocks.keyUp();
  now.mockRestore();
  expect(mocks.saveSettings).toHaveBeenCalledWith({ activeSlot: 1 });
  expect(mocks.refresh).not.toHaveBeenCalled();
  expect(mocks.saveGlobals).not.toHaveBeenCalled();
});

test("unconfigured key ignores presses", () => {
  mocks.settings.slots = [];
  expect(render("key")).toContain("Configure Slots");
  mocks.keyDown();
  mocks.keyUp();
  expect(mocks.saveGlobals).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
});
