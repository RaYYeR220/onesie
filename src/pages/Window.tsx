import { useEffect, useState } from "react";
import { api, type PublicGift } from "../api.ts";
import { Link } from "../router.tsx";

export function Window() {
  const [gifts, setGifts] = useState<PublicGift[] | null>(null);
  useEffect(() => {
    api.window().then(setGifts).catch(() => setGifts([]));
  }, []);

  return (
    <section className="window">
      <h1>In the window</h1>
      <p className="muted">
        Real gifts, each built live by a Netlify agent for one person, and shown here because their giver said yes. A few were made by us to show
        what the workshop does. Open any of them and use it.
      </p>
      {gifts === null && <p className="loading">looking in the window…</p>}
      {gifts?.length === 0 && <p className="muted">Nothing in the window yet.</p>}
      <ul className="window-grid">
        {gifts?.map((g) => {
          const b = g.builds[0];
          const mins = b.startedAt && b.doneAt ? Math.max(1, Math.round((b.doneAt - b.startedAt) / 60000)) : null;
          return (
            <li key={g.id}>
              <Link to={`/g/${g.id}`} className="window-card">
                <span className="t">
                  <i style={{ background: g.spec.accent }} />
                  {g.spec.title}
                </span>
                <span className="who">
                  for {g.recipient}, {g.relationship}
                </span>
                <span className="stats">
                  {mins ? `built in ${mins} min` : ""}
                  {typeof b.credits === "number" ? ` · ${b.credits} credits` : ""}
                  {g.builds.filter((x) => x.state === "ready").length > 1 ? ` · v${g.builds.filter((x) => x.state === "ready").length}` : ""}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
