import { useEffect, useRef, useState } from "react";
import type { PublicGift } from "./api.ts";
import { Link } from "./router.tsx";

/** A window card: the real gift, running, at a third of its size. */
export function GiftCard({ g }: { g: PublicGift }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [visible, setVisible] = useState(false);
  const first = g.builds[0];
  const versions = g.builds.filter((b) => b.state === "ready").length;
  const secs = first.startedAt && first.doneAt ? Math.round((first.doneAt - first.startedAt) / 1000) : null;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / 390);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "200px" });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <Link to={`/g/${g.id}`} className="window-card">
      <div className="mini-frame" ref={frame} aria-hidden="true">
        {visible && g.liveUrl && (
          <iframe src={g.liveUrl} title="" tabIndex={-1} loading="lazy" sandbox="allow-scripts allow-same-origin" style={{ transform: `scale(${scale})` }} />
        )}
      </div>
      <span className="t">
        <i style={{ background: g.spec.accent }} />
        {g.spec.title}
      </span>
      <span className="who">
        for {g.recipient}, {g.relationship}
      </span>
      <span className="stats">
        {secs ? `built in ${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, "0")}s` : ""}
        {typeof first.credits === "number" ? ` · ${first.credits} credits` : ""}
        {versions > 1 ? ` · v${versions}` : ""}
      </span>
    </Link>
  );
}
