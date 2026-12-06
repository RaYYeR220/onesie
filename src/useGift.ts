import { useEffect, useRef, useState } from "react";
import { api, type PublicGift } from "./api.ts";

/**
 * Follows one gift live. Uses the server's event stream while it's available and
 * falls back to polling when the stream is busy or the browser drops it.
 */
export function useGift(id: string | undefined) {
  const [gift, setGift] = useState<PublicGift | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seenAt = useRef(new Map<string, number>());
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!id) return;
    let stopped = false;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const accept = (g: PublicGift) => {
      const now = Date.now();
      for (const b of g.builds) {
        b.steps.forEach((s, i) => {
          const k = `${b.id}:${i}:${s.title}`;
          if (!seenAt.current.has(k)) seenAt.current.set(k, now);
        });
      }
      setGift(g);
      setError(null);
    };

    const settled = (g: PublicGift) => g.builds.every((b) => b.state === "ready" || b.state === "failed");

    const poll = async () => {
      if (stopped) return;
      try {
        const g = await api.gift(id);
        accept(g);
        timer = setTimeout(poll, settled(g) ? 20_000 : 3_000);
      } catch (e) {
        setError((e as Error).message);
        timer = setTimeout(poll, 6_000);
      }
    };

    const stream = () => {
      source = new EventSource(`/api/gifts/${encodeURIComponent(id)}/events`);
      source.addEventListener("gift", (ev) => accept(JSON.parse((ev as MessageEvent).data)));
      source.onerror = () => {
        source?.close();
        source = null;
        if (!stopped) poll();
      };
    };

    api
      .gift(id)
      .then((g) => {
        if (stopped) return;
        accept(g);
        if (!settled(g)) stream();
        else timer = setTimeout(poll, 20_000);
      })
      .catch((e) => setError((e as Error).message));

    return () => {
      stopped = true;
      source?.close();
      if (timer) clearTimeout(timer);
    };
  }, [id, nonce]);

  /** When this device first saw each step (the API reports steps without times). */
  const stepSeenAt = (buildId: string, index: number, title: string) => seenAt.current.get(`${buildId}:${index}:${title}`);

  /** Show a fresh copy now and follow it closely again (after asking for a change). */
  const restream = (g: PublicGift) => {
    setGift(g);
    setNonce((n) => n + 1);
  };

  return { gift, error, stepSeenAt, restream };
}
