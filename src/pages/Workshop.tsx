import { useEffect, useState } from "react";
import { giftLink, mine, type PublicGift } from "../api.ts";
import { useGift } from "../useGift.ts";

type Build = PublicGift["builds"][number];

const RAIL: { key: string; label: string }[] = [
  { key: "queued", label: "Waiting for the bench" },
  { key: "starting", label: "Agent starting" },
  { key: "building", label: "Building" },
  { key: "deploying", label: "Deploying" },
  { key: "checking", label: "Checking it opens" },
  { key: "ready", label: "Ready to wrap" },
];

function railIndex(state: Build["state"]) {
  const i = RAIL.findIndex((r) => r.key === state);
  return i < 0 ? 0 : i;
}

export function Workshop({ id }: { id: string }) {
  const { gift, error, stepSeenAt } = useGift(id);
  const own = mine.get(id);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (error && !gift) return <section className="workshop"><p className="problem">{error}</p></section>;
  if (!gift) return <section className="workshop"><p className="muted">Opening the workshop…</p></section>;

  const build = gift.builds[0];
  const done = build.state === "ready";
  const failed = build.state === "failed";
  const elapsed = build.startedAt ? Math.round(((build.doneAt ?? now) - build.startedAt) / 1000) : 0;
  const link = own ? giftLink(id, own.recipientKey) : null;

  return (
    <section className="workshop">
      <header className="workshop-head">
        <p className="kicker">For {gift.recipient} · from {gift.giver}</p>
        <h1>{gift.spec.title}</h1>
        <p className="muted">{gift.spec.purpose}</p>
      </header>

      <div className="bench">
        <div className="bench-log" aria-live="polite">
          <ol className="rail">
            {RAIL.map((r, i) => (
              <li key={r.key} data-state={failed && i === railIndex(build.state) ? "failed" : i < railIndex(build.state) || done ? "done" : i === railIndex(build.state) ? "now" : "later"}>
                {r.label}
                {r.key === "queued" && build.state === "queued" && gift.queuePosition !== null && (
                  <span className="muted"> · {gift.queuePosition === 0 ? "you're next" : `${gift.queuePosition} ahead of you`}</span>
                )}
              </li>
            ))}
          </ol>

          {build.currentTask && !done && <p className="current">{build.currentTask}</p>}

          <ol className="steps">
            {build.steps.map((s, i) => {
              const at = stepSeenAt(build.id, i, s.title);
              return (
                <li key={`${i}:${s.title}`}>
                  <span className="step-title">{s.title}</span>
                  {s.message && <span className="step-msg">{s.message}</span>}
                  {at && <time className="faint small">seen {new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>}
                </li>
              );
            })}
          </ol>

          {failed && <p className="problem" role="alert">{build.error}</p>}

          {(done || failed) && (
            <p className="receipt faint small">
              {done ? "Built" : "Stopped"} in {Math.floor(elapsed / 60)}m {elapsed % 60}s · {build.steps.length} steps
              {typeof build.credits === "number" ? ` · ${build.credits} credits` : ""}
            </p>
          )}
          {!done && !failed && build.startedAt && <p className="faint small">Working for {Math.floor(elapsed / 60)}m {elapsed % 60}s · a gift usually takes a few minutes</p>}
        </div>

        <div className="bench-preview">
          {gift.liveUrl ? (
            <iframe className="preview" src={gift.liveUrl} title={`${gift.spec.title}, made for ${gift.recipient}`} sandbox="allow-scripts allow-same-origin allow-forms" />
          ) : (
            <div className="preview preview-sketch" aria-label="Sketch from your answers, not built yet">
              <p className="faint small">Sketch from your answers, not built yet</p>
              <strong style={{ color: gift.spec.accent }}>{gift.spec.title}</strong>
              <ul>
                {gift.spec.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {done && (
        <div className="wrap">
          <h2>Wrapped and ready.</h2>
          {link ? (
            <>
              <p className="muted">Send this link to {gift.recipient}. It opens with your note first, then their app. They can ask for two changes.</p>
              <div className="row">
                <input className="input" readOnly value={link} aria-label="Gift link" onFocus={(e) => e.currentTarget.select()} />
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
            </>
          ) : (
            <p className="muted">This gift was made on another device. The giver has the link.</p>
          )}
        </div>
      )}
    </section>
  );
}
