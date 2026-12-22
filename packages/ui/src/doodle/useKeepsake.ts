import { useRef, useState } from "react";
import { handOver, renderKeepsake } from "./keepsake";
import type { Keepsake } from "./keepsake-layout";

export type KeepsakeStatus = "save" | "saving" | "done" | "failed";

export interface KeepsakeSaver {
  /** How saving the thing called `id` is going; "save" until it is tapped. */
  statusOf: (id: string) => KeepsakeStatus;
  /** Call from the tap itself: a browser opens the share sheet only in answer to one. */
  save: (id: string, keepsake: Keepsake, fileName: string) => void;
}

/**
 * Saves one picture at a time, for a screen with one or many to save. A tap while a picture is
 * being made is ignored; an open share sheet blocks nothing, since some browsers never say it
 * closed.
 */
export function useKeepsake(render: (keepsake: Keepsake) => Promise<Blob> = renderKeepsake): KeepsakeSaver {
  const [latest, setLatest] = useState<{ id: string; status: KeepsakeStatus } | null>(null);
  const making = useRef(false);

  const settle = (id: string, status: KeepsakeStatus) =>
    setLatest((now) => (now?.id === id ? { id, status } : now));

  const run = async (id: string, keepsake: Keepsake, fileName: string) => {
    try {
      making.current = true;
      const png = await render(keepsake).finally(() => {
        making.current = false;
      });
      const outcome = await handOver(new File([png], fileName, { type: "image/png" }));
      settle(id, outcome === "done" ? "done" : "save");
    } catch (error) {
      console.warn("Could not save the picture", error);
      settle(id, "failed");
    }
  };

  return {
    statusOf: (id) => (latest?.id === id ? latest.status : "save"),
    save: (id, keepsake, fileName) => {
      if (making.current) return;
      setLatest({ id, status: "saving" });
      void run(id, keepsake, fileName);
    },
  };
}
