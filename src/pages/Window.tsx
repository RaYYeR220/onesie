import { useEffect, useState } from "react";
import { api, type PublicGift } from "../api.ts";
import { GiftCard } from "../GiftCard.tsx";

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
        {gifts?.map((g) => (
          <li key={g.id}>
            <GiftCard g={g} />
          </li>
        ))}
      </ul>
    </section>
  );
}
