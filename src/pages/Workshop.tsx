import { useEffect, useState } from "react";
import { giftLink, mine } from "../api.ts";
import { useGift } from "../useGift.ts";

const STATE_LABEL: Record<string, string> = {
  queued: "queued",
  starting: "starting",
  building: "running",
  deploying: "deploying",
  checking: "checking",
  ready: "done",
  failed: "error",
};

function clock(s: number) {
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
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
  const running = !done && !failed;
  const elapsed = build.startedAt ? Math.max(0, Math.round(((build.doneAt ?? now) - build.startedAt) / 1000)) : 0;
  const link = own ? giftLink(id, own.recipientKey) : null;
  const uiState = STATE_LABEL[build.state] ?? build.state;

  return (
    <section className="workshop">
      <header className="workshop-head">
        <span className="kicker">For {gift.recipient} · from {gift.giver}</span>
        <h1>{gift.spec.title}</h1>
        <p className="muted">{gift.spec.purpose}</p>
      </header>

      <div className="bench">
        <div aria-live="polite">
          <div className="run-head">
            <span className="dot" style={{ width: 9, height: 9, borderRadius: 2, background: gift.spec.accent }} />
            <span>Agent Runner</span>
            <span className="state" data-s={done ? "done" : running && build.state !== "queued" ? "running" : "new"}>
              <i />
              {uiState}
            </span>
            <span className="meta">
              {build.steps.length > 0 && <>step <b>{build.steps.length}</b> · </>}
              {build.startedAt ? <b>{clock(elapsed)}</b> : "waiting"}
              {typeof build.credits === "number" && <> · <b>{build.credits}</b> credits</>}
            </span>
          </div>

          {build.state === "queued" && (
            <p className="waiting">
              Waiting for the bench.{" "}
              {gift.queuePosition === 0 ? "You're next." : gift.queuePosition ? `${gift.queuePosition} ahead of you.` : ""} One gift is built at a time
              on the free plan.
            </p>
          )}

          <ol className="steps">
            {build.steps.map((s, i) => {
              const at = stepSeenAt(build.id, i, s.title);
              return (
                <li key={`${i}:${s.title}`}>
                  <span className="ix">{String(i + 1).padStart(2, "0")}</span>
                  <span className="tt">{s.title}</span>
                  {at ? <time>{new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time> : <span />}
                  {s.message && <span className="msg">{s.message}</span>}
                </li>
              );
            })}
          </ol>

          {running && build.state !== "queued" && (
            <div className="task">
              <span className="k">current_task</span>
              <span className="v live">{build.currentTask || (build.state === "starting" ? "Starting the agent" : build.state === "deploying" ? "Publishing the deploy preview" : build.state === "checking" ? "Opening the preview to check it" : "Working")}</span>
            </div>
          )}
          {done && build.summary && (
            <div className="task">
              <span className="k">result</span>
              <span className="v">{build.summary}</span>
            </div>
          )}
          {failed && <p className="problem" role="alert" style={{ marginTop: 18 }}>{build.error}</p>}
          {(done || failed) && (
            <p className="receipt-line">
              {done ? "built" : "stopped"} in {clock(elapsed)} · {build.steps.length} steps
              {typeof build.credits === "number" ? ` · ${build.credits} credits` : ""}
            </p>
          )}
        </div>

        <div>
          <div className="phone">
            {gift.liveUrl ? (
              <iframe src={gift.liveUrl} title={`${gift.spec.title}, made for ${gift.recipient}`} sandbox="allow-scripts allow-same-origin allow-forms" />
            ) : (
              <div className="sketch">
                <span className="lbl">sketch from your answers, not built yet</span>
                <strong>
                  <i style={{ background: gift.spec.accent }} />
                  {gift.spec.title}
                </strong>
                <ul>
                  {gift.spec.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <p className="phone-cap">{gift.liveUrl ? "deploy preview · live and checked" : running ? "the real app appears here when its preview is live" : ""}</p>
        </div>
      </div>

      {done && (
        <div className="wrapped">
          <h2>Wrapped and ready.</h2>
          {link ? (
            <>
              <p className="muted">
                Send this link to {gift.recipient}. It opens with your note first, then their app. They can ask for two changes in their own words.
              </p>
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
