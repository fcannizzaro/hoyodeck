import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { HoyoAccount } from "@hoyodeck/shared/types";
import type { ActionRegistration } from "../src/services/data-controller.types";

const mocks = vi.hoisted(() => ({
  state: undefined as unknown,
  effect: undefined as (() => void | (() => void)) | undefined,
  register: vi.fn<(registration: ActionRegistration) => void>(),
  unregister: vi.fn(),
  requestUpdate: vi.fn(),
}));
vi.mock("react", () => ({
  useState: () => [
    mocks.state,
    (value: unknown) => {
      mocks.state = value;
    },
  ],
  useEffect: (effect: typeof mocks.effect) => {
    mocks.effect = effect;
  },
}));
vi.mock("@fcannizzaro/streamdeck-react", () => ({ useAction: () => ({ id: "dial" }) }));
vi.mock("../src/services/data-controller", () => ({ dataController: mocks }));
import { useAutomaticWishPity } from "../src/hooks/use-automatic-wish-pity";

const account: HoyoAccount = {
  id: "a",
  name: "Synthetic",
  auth: {},
  authStatus: "valid",
  uids: { hsr: "600123456" },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.state = undefined;
  mocks.effect = undefined;
  mocks.requestUpdate.mockResolvedValue(undefined);
});

test("subscribes to the selected account and banner, refreshes, and unregisters", () => {
  const result = useAutomaticWishPity(account, true, "lightcone");
  const cleanup = mocks.effect!();
  expect(mocks.register.mock.lastCall![0]).toMatchObject({
    actionId: "dial:wish-pity",
    accountId: "a",
    dataTypes: ["hsr:lightcone-pity"],
  });
  expect(mocks.requestUpdate).toHaveBeenCalledExactlyOnceWith("a", "hsr");
  result.refresh();
  expect(mocks.requestUpdate).toHaveBeenCalledTimes(2);
  cleanup!();
  expect(mocks.unregister).toHaveBeenCalledWith("dial:wish-pity");
});

test("does not fetch or register manual slots, missing accounts, or accounts without an HSR UID", () => {
  for (const [selected, enabled] of [
    [account, false],
    [undefined, true],
    [{ ...account, uids: {} }, true],
  ] as const) {
    useAutomaticWishPity(selected, enabled, "character").refresh();
    mocks.effect!();
  }
  expect(mocks.register).not.toHaveBeenCalled();
  expect(mocks.requestUpdate).not.toHaveBeenCalled();
});

test("hides previous counts immediately after switching account, UID, banner, or mode", () => {
  useAutomaticWishPity(account, true, "character");
  mocks.effect!();
  const registration = mocks.register.mock.lastCall![0];
  const entry = { status: "ok" as const, data: 42, fetchedAt: 1 };
  registration.listener({ accountId: "a", dataType: "hsr:character-pity", entry });
  expect(useAutomaticWishPity(account, true, "character").entry).toEqual(entry);
  expect(useAutomaticWishPity({ ...account, id: "b" }, true, "character").entry).toBeUndefined();
  expect(
    useAutomaticWishPity({ ...account, uids: { hsr: "700123456" } }, true, "character").entry,
  ).toBeUndefined();
  expect(useAutomaticWishPity(account, true, "lightcone").entry).toBeUndefined();
  expect(useAutomaticWishPity(account, false, "character").entry).toBeUndefined();
  registration.onAccountRemoved!();
  expect(useAutomaticWishPity(account, true, "character").entry).toBeUndefined();
});
