import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import type { ReactElement, ReactNode } from "react";
import type { UnifiedEndgameSettings } from "@hoyodeck/shared/types";
import type { EndgameKeyProps } from "../src/components/endgame-key";

const mocks = vi.hoisted(() => ({
  settings: { game: "zzz", mode: "ending-soonest" } as UnifiedEndgameSettings,
  entries: {} as Record<string, { status: string; data?: unknown }>,
  image: vi.fn((path: string) => path),
  refresh: vi.fn(),
  press: () => {},
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: () => [0, vi.fn()],
}));
vi.mock("@fcannizzaro/streamdeck-react", () => ({
  defineAction: (action: unknown) => action,
  useSettings: () => [mocks.settings],
  useGlobalSettings: () => [{ disableAnimations: true }],
  useKeyDown: (callback: typeof mocks.press) => {
    mocks.press = callback;
  },
  useInterval: vi.fn(),
  cn: (...classes: string[]) => classes.join(" "),
}));
vi.mock("@elgato/streamdeck", () => ({ default: { logger: { debug: vi.fn(), error: vi.fn() } } }));
vi.mock("../src/utils/debug", () => ({ debug: { log: vi.fn() } }));
vi.mock("../src/contexts/account-context", () => ({
  AccountProvider: () => null,
  useAccount: () => ({ status: "resolved" }),
}));
vi.mock("../src/contexts/data-context", () => ({
  DataProvider: () => null,
  useData: () => ({ getData: (type: string) => mocks.entries[type], requestUpdate: mocks.refresh }),
}));
vi.mock("../src/hooks/use-local-image-data-uri", () => ({ useLocalImageDataUri: mocks.image }));
import { endgameAction } from "../src/actions/common/endgame";
import { EndgameKey } from "../src/components/endgame-key";

function props(): EndgameKeyProps {
  const Key = endgameAction.key! as () => ReactElement<EndgameKeyProps>;
  return Key().props;
}
function text(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (typeof element.type === "function")
    return text((element.type as (props: unknown) => ReactNode)(element.props));
  return text(element.props?.children);
}
const day = 86400000;
const now = Date.parse("2026-11-16T12:00:00Z");
const annihilation = {
  unlock: true,
  list: [{ star: 3 }, { star: 2 }],
  refresh_time: 172800,
  endMs: now + 2 * day,
};
const threshold = {
  void_front_id: 12,
  end_ts_over_42_days: false,
  end_ts: 12,
  has_ending_record: true,
  total_score: 123456,
  endMs: now + 12 * day,
};
const lostVoid = {
  unlock: true,
  refresh_time: 86400,
  abyss_duty: { cur_duty: 2, max_duty: 3 },
  endMs: now + day,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mocks.settings = { game: "zzz", mode: "ending-soonest" };
  mocks.entries = {
    "zzz:annihilation-simulacrum": { status: "ok", data: annihilation },
    "zzz:threshold-simulation": { status: "ok", data: threshold },
    "zzz:lost-void": { status: "ok", data: lostVoid },
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test.each([
  { mode: "annihilation-simulacrum", progress: "5*", timer: "2 days" },
  { mode: "threshold-simulation", progress: "123.5K", timer: "12 days" },
  { mode: "lost-void", progress: "2/3", timer: "1 day" },
])("renders $mode with its own artwork and meaningful progress", ({ mode, progress, timer }) => {
  mocks.settings.mode = mode as UnifiedEndgameSettings["mode"];
  const output = text(EndgameKey(props()));
  expect(output).toContain(progress);
  expect(output).toContain(timer);
  expect(mocks.image).toHaveBeenLastCalledWith(`imgs/actions/zzz/${mode}.png`);
  mocks.press();
  expect(mocks.refresh).toHaveBeenCalledOnce();
});

test("Ending Soonest considers all new modes, skipping failed, locked, capped, and expired data", () => {
  const config = props();
  EndgameKey(config);
  expect(mocks.image).toHaveBeenLastCalledWith("imgs/actions/zzz/lost-void.png");
  mocks.entries["zzz:lost-void"] = { status: "error" };
  EndgameKey(config);
  expect(mocks.image).toHaveBeenLastCalledWith("imgs/actions/zzz/annihilation-simulacrum.png");
  mocks.entries["zzz:annihilation-simulacrum"]!.data = { ...annihilation, unlock: false };
  EndgameKey(config);
  expect(mocks.image).toHaveBeenLastCalledWith("imgs/actions/zzz/threshold-simulation.png");
  mocks.entries["zzz:threshold-simulation"]!.data = { ...threshold, end_ts_over_42_days: true };
  EndgameKey(config);
  expect(mocks.image).toHaveBeenLastCalledWith("imgs/actions/zzz/sd.webp");
  mocks.entries["zzz:lost-void"] = { status: "ok", data: { ...lostVoid, endMs: now - 1 } };
  EndgameKey(config);
  expect(mocks.image).toHaveBeenLastCalledWith("imgs/actions/zzz/sd.webp");
});

test("locked modes show no fabricated progress or deadline", () => {
  expect(props().formatData("annihilation-simulacrum", { ...annihilation, unlock: false })).toEqual(
    { progressText: "--", timerText: "Locked" },
  );
  expect(props().formatData("lost-void", { ...lostVoid, unlock: false })).toEqual({
    progressText: "--",
    timerText: "Locked",
  });
});

test("Threshold displays capped days explicitly and shows zero when no run is recorded", () => {
  const formatted = props().formatData("threshold-simulation", {
    ...threshold,
    end_ts_over_42_days: true,
    has_ending_record: false,
  });
  expect(formatted).toMatchObject({ progressText: "0", timerText: ">42 days" });
  expect(formatted.endMs).toBeUndefined();
});

test("relative deadlines do not move forward on subsequent renders", () => {
  const format = props().formatData;
  const initial = format("lost-void", lostVoid).endMs;
  vi.advanceTimersByTime(day + 1);
  expect(format("lost-void", lostVoid)).toMatchObject({ endMs: initial, timerText: "Ended" });
});
