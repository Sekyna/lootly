"use client";

import { useEffect, useState } from "react";
import { useLootly } from "./providers";

/** Load data from the active service; reload on writes and on live subscriptions. */
export function useData<T>(fn: () => Promise<T>, deps: unknown[], subscribeKeys: string[] = []) {
  const { version, service } = useLootly();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fn().then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, tick, service, ...deps]);

  const keys = subscribeKeys.join("|");
  useEffect(() => {
    if (!keys) return;
    const unsubs = keys.split("|").map((k) => service.subscribe(k, () => setTick((t) => t + 1)));
    return () => unsubs.forEach((u) => u());
  }, [keys, service]);

  return { data, error, loading: data === undefined && !error };
}
