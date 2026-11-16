import { useEffect, useState } from "react";
import { useAction } from "@fcannizzaro/streamdeck-react";
import type { HoyoAccount } from "@hoyodeck/shared/types";
import { dataController } from "@/services/data-controller";
import type { DataEntry } from "@/services/data-controller.types";

type PityDataType = "hsr:character-pity" | "hsr:lightcone-pity";

/** Subscribe only while an automatic HSR slot is displayed. */
export function useAutomaticWishPity(
  account: HoyoAccount | undefined,
  enabled: boolean,
  bannerType: string,
) {
  const { id } = useAction();
  const dataType: PityDataType =
    bannerType === "lightcone" ? "hsr:lightcone-pity" : "hsr:character-pity";
  const accountId = account?.id;
  const uid = account?.uids.hsr;
  const subscriptionKey = `${id}:${accountId}:${uid}:${dataType}`;
  const [result, setResult] = useState<{ key: string; entry: DataEntry<number> }>();

  useEffect(() => {
    if (!enabled || !accountId || !uid) return;
    const actionId = `${id}:wish-pity`;
    setResult(undefined);
    dataController.register({
      actionId,
      accountId,
      dataTypes: [dataType],
      listener: (update) => {
        if (update.dataType === dataType) {
          setResult({ key: subscriptionKey, entry: update.entry as DataEntry<number> });
        }
      },
      onAccountRemoved: () => setResult(undefined),
    });
    void dataController.requestUpdate(accountId, "hsr");
    return () => dataController.unregister(actionId);
  }, [id, accountId, uid, enabled, dataType, subscriptionKey]);

  return {
    entry: enabled && result?.key === subscriptionKey ? result.entry : undefined,
    refresh: () => {
      if (enabled && accountId && uid) void dataController.requestUpdate(accountId, "hsr");
    },
  };
}
