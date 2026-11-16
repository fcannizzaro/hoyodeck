import { useCallback, useRef } from "react";
import {
  defineAction,
  useSettings,
  useKeyDown,
  useKeyUp,
  useGlobalSettings,
  useDialRotate,
  useTouchTap,
  useDialDown,
  useDialHint,
  useSpring,
  SpringPresets,
  cn,
} from "@fcannizzaro/streamdeck-react";
import type { JsonObject } from "@elgato/utils";
import type {
  GameId,
  GlobalSettings,
  HoyoAccount,
  WishTrackerSettings,
  WishTrackerSlot,
  WishTrackerBannerType,
  WishPityData,
} from "@hoyodeck/shared/types";
import { useAutomaticWishPity } from "@/hooks/use-automatic-wish-pity";
import { useLocalImageDataUri } from "@/hooks/use-local-image-data-uri";

// ─── Constants ────────────────────────────────────────────────────

const BANNER_LABELS: Record<WishTrackerBannerType, string> = {
  character: "Character",
  weapon: "Weapon",
  lightcone: "Weapon",
  "w-engine": "Weapon",
};

/** Hard pity values per game and banner type */
const HARD_PITY: Record<GameId, Record<string, number>> = {
  gi: { character: 90, weapon: 80 },
  hsr: { character: 90, lightcone: 80 },
  zzz: { character: 90, "w-engine": 80 },
};

/** Per-game wish item icon paths */
const WISH_ICON_PATHS: Record<GameId, string> = {
  gi: "imgs/actions/gi/wish.webp",
  hsr: "imgs/actions/hsr/wish.webp",
  zzz: "imgs/actions/zzz/wish.webp",
};

/** Game avatar icon paths for the top tab bar */
const GAME_ICON_PATHS: Record<GameId, string> = {
  gi: "imgs/games/gi.webp",
  hsr: "imgs/games/hsr.webp",
  zzz: "imgs/games/zzz.webp",
};

// ─── Helpers ──────────────────────────────────────────────────────

function getHardPity(game: GameId, bannerType: WishTrackerBannerType): number {
  return HARD_PITY[game]?.[bannerType] ?? 90;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

// ─── Pity data hook (reads/writes global settings) ────────────────

function useWishPity(game: GameId, bannerType: WishTrackerBannerType) {
  const [globalSettings, setGlobalSettings] = useGlobalSettings<GlobalSettings & JsonObject>();

  const key = `${game}:${bannerType}`;
  const data: WishPityData = globalSettings.wishTrackers?.[key] ?? { pity: 0, guaranteed: false };
  const hardPity = getHardPity(game, bannerType);

  const update = useCallback(
    (partial: Partial<WishPityData>) => {
      const current = globalSettings.wishTrackers?.[key] ?? { pity: 0, guaranteed: false };
      const next = { ...current, ...partial };
      setGlobalSettings({
        wishTrackers: { ...globalSettings.wishTrackers, [key]: next },
      });
    },
    [key, globalSettings.wishTrackers],
  );

  return { pity: data.pity, hardPity, update };
}

// ─── Game Tab ─────────────────────────────────────────────────────

interface GameTabProps {
  game: GameId;
  accountName: string | undefined;
  active: boolean;
}

function GameTab({ game, accountName, active }: GameTabProps) {
  const gameIcon = useLocalImageDataUri(GAME_ICON_PATHS[game]);

  return (
    <div
      className={cn(
        "flex-1 flex items-center justify-center h-5.5",
        active ? "bg-white/15" : "opacity-40",
      )}
    >
      <img src={gameIcon} width={14} height={14} className="rounded-sm" />
      {accountName && (
        <span
          className={cn(
            "text-[12px] text-white font-body ml-1",
            active ? "font-bold" : "font-medium",
          )}
        >
          {accountName}
        </span>
      )}
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────

function EmptyDial() {
  return (
    <div className="flex items-center justify-center w-50 h-25 bg-surface">
      <span className="text-xs font-semibold text-white/40 font-body">Configure Slots</span>
    </div>
  );
}

// ─── Dial Component ───────────────────────────────────────────────

/**
 * Wish Tracker dial component for the Stream Deck+ encoder display.
 *
 * Layout (200×100):
 *  - Top bar (22px): game tabs from configured slots
 *  - Main area (flex-1): large pity counter + wish icon, banner label
 *
 * Interaction:
 *  - Touch: cycle active slot (game)
 *  - Long touch: reset manual pity or refresh automatic HSR pity
 *  - Dial rotate: +1 manual pity per tick
 *  - Dial press: +10 manual pity or refresh automatic HSR pity
 */
function WishTracker({ variant }: { variant: "key" | "dial" }) {
  const keyDownAt = useRef(0);
  const isKey = variant === "key";
  const [settings, setSettings] = useSettings<WishTrackerSettings & JsonObject>();
  const [globalSettings] = useGlobalSettings<GlobalSettings & JsonObject>();

  const accounts = globalSettings.accounts ?? {};
  const slots: WishTrackerSlot[] = settings.slots ?? [];
  const rawActiveSlot = settings.activeSlot ?? 0;
  const activeSlot = slots.length > 0 ? clamp(rawActiveSlot, 0, slots.length - 1) : 0;
  const activeGame: GameId = slots[activeSlot]?.game ?? "gi";
  const requestedBanner = settings.bannerType ?? "character";
  const bannerType: WishTrackerBannerType = HARD_PITY[activeGame][requestedBanner]
    ? requestedBanner
    : "character";
  const automatic = activeGame === "hsr" && slots[activeSlot]?.counterMode === "automatic";
  const account = accounts[slots[activeSlot]?.accountId ?? ""];
  const { entry, refresh, loginRequired } = useAutomaticWishPity(account, automatic, bannerType);

  const { pity: manualPity, hardPity, update: updatePity } = useWishPity(activeGame, bannerType);
  const pity = automatic ? (entry?.status === "ok" ? entry.data : 0) : manualPity;
  const automaticStatus = !account?.uids.hsr
    ? "Select Account"
    : loginRequired
      ? "Sign in again"
      : entry?.status === "error"
        ? "Sync failed"
        : "Syncing...";
  useDialHint({
    rotate: automatic ? "" : "+1 pity",
    press: automatic ? (loginRequired ? "Sign in" : "Refresh pity") : "+10 pity",
    touch: "Change game",
    longTouch: automatic ? (loginRequired ? "Sign in" : "Refresh pity") : "Reset pity",
  });
  const { value: animatedPity } = useSpring(pity, SpringPresets.snap);
  const wishIcon = useLocalImageDataUri(WISH_ICON_PATHS[activeGame]);

  const displayPity = Math.round(animatedPity);
  const ratio = hardPity > 0 ? Math.min(Math.max(pity / hardPity, 0), 1) : 0;
  const pityColorClass =
    ratio >= 0.9 ? "text-danger" : ratio >= 0.7 ? "text-warning" : "text-white";

  // Dial rotate: +1 pity per tick
  useDialRotate(({ ticks }) => {
    if (slots.length === 0 || automatic) return;
    const newPity = clamp(pity + ticks, 0, hardPity);
    updatePity({ pity: newPity });
  });

  // Automatic mode refreshes instead of changing the saved manual count.
  useDialDown(() => {
    if (slots.length === 0) return;
    if (automatic) {
      refresh();
      return;
    }
    const newPity = clamp(pity + 10, 0, hardPity);
    updatePity({ pity: newPity });
  });

  // Touch cycles slots; long touch resets manual pity or refreshes automatic pity.
  useTouchTap(({ hold }) => {
    if (slots.length === 0) return;
    if (hold) {
      if (automatic) {
        refresh();
        return;
      }
      updatePity({ pity: 0 });
      return;
    }
    const nextSlot = (activeSlot + 1) % slots.length;
    setSettings({ activeSlot: nextSlot });
  });

  useKeyDown(() => {
    keyDownAt.current = Date.now();
  });
  useKeyUp(() => {
    if (slots.length === 0) return;
    if (Date.now() - keyDownAt.current >= 500) {
      setSettings({ activeSlot: (activeSlot + 1) % slots.length });
      return;
    }
    if (automatic) {
      refresh();
      return;
    }
    updatePity({ pity: clamp(pity + 1, 0, hardPity) });
  });

  if (slots.length === 0) {
    return isKey ? (
      <div className="flex items-center justify-center w-full h-full bg-surface">
        <span className="text-sm font-semibold text-white/40 font-body">Configure Slots</span>
      </div>
    ) : (
      <EmptyDial />
    );
  }

  if (isKey) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full bg-surface gap-1">
        <img src={wishIcon} width={40} height={40} />
        {automatic && (entry?.status !== "ok" || loginRequired) ? (
          <span className="text-sm font-semibold text-white/60 font-body">{automaticStatus}</span>
        ) : (
          <div className="flex items-baseline">
            <span
              className={cn("text-[36px] font-extrabold font-body leading-none", pityColorClass)}
            >
              {displayPity}
            </span>
            <span className="text-sm font-semibold text-white/35 font-body">/{hardPity}</span>
          </div>
        )}
        <span className="text-2xs font-semibold text-white/50 font-body">
          {BANNER_LABELS[bannerType]}
          {automatic ? " · Auto" : ""}
        </span>
        {account?.name && <span className="text-2xs text-white/50 font-body">{account.name}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col w-50 h-25 bg-surface">
      {/* ── Top bar: game tabs from configured slots ── */}
      <div className="flex h-5.5">
        {slots.map((slot, i) => {
          const account = accounts[slot.accountId] as HoyoAccount | undefined;
          return (
            <GameTab
              key={`${slot.game}-${i}`}
              game={slot.game}
              accountName={account?.name}
              active={i === activeSlot}
            />
          );
        })}
      </div>

      {/* ── Main area: pity counter + wish icon ── */}
      <div className="flex-1 flex items-center justify-center">
        {/* Pity counter */}
        {automatic && (entry?.status !== "ok" || loginRequired) ? (
          <span className="text-[14px] font-semibold text-white/60 font-body mr-2">
            {automaticStatus}
          </span>
        ) : (
          <div className="flex items-baseline mr-2">
            <span
              className={cn("text-[32px] font-extrabold font-body leading-none", pityColorClass)}
            >
              {displayPity}
            </span>
            <span className="text-sm font-semibold text-white/35 font-body ml-0.75">
              /{hardPity}
            </span>
          </div>
        )}

        {/* Wish icon */}
        <img src={wishIcon} width={44} height={44} />
      </div>

      {/* ── Bottom bar: banner type label ── */}
      <div className="flex items-center justify-center h-4.5 bg-overlay-white">
        <span className="text-2xs font-semibold text-white/50 font-body">
          {BANNER_LABELS[bannerType]}
          {automatic ? " · Auto" : ""}
        </span>
      </div>
    </div>
  );
}

function WishTrackerKey() {
  return <WishTracker variant="key" />;
}

function WishTrackerDial() {
  return <WishTracker variant="dial" />;
}

// ─── Action Definition ────────────────────────────────────────────

export const wishTrackerAction = defineAction<WishTrackerSettings & JsonObject>({
  uuid: "com.fcannizzaro.hoyodeck.wish-tracker",
  key: WishTrackerKey,
  dial: WishTrackerDial,
  info: {
    name: "Wish Tracker",
    disableCaching: true,
    icon: "imgs/actions/common/wish-tracker-icon",
    tooltip: "Banner pity counter with automatic HoYoLAB sync for Honkai: Star Rail",
    states: [{ image: "imgs/actions/gi/5-star", titleAlignment: "middle" }],
    encoder: {
      layout: "$A0",
      triggerDescription: {
        rotate: "+1 pity",
        push: "+10 pity",
        touch: "Change game",
        longTouch: "Reset pity",
      },
    },
  },
});
