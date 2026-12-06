import { useMemo, useState } from "react";
import { api, ApiError } from "../api.ts";
import { useGift } from "../useGift.ts";

export function Gift({ id, search }: { id: string; search: string }) {
  const key = useMemo(() => new URLSearchParams(search).get("k") ?? "", [search]);
  const { gift, error, restream } = useGift(id);
  const [open, setOpen] = useState(false);
  const [request, setRequest] = useState("");
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState<string | null>(null);

  if (error && !gift) return <section className="gift"><p className="problem">{error}</p></section>;
  if (!gift) return <section className="gift"><p className="muted">Finding your gift…</p></section>;

  const versions = gift.builds.filter((b) => b.state === "ready" && b.deployUrl);
  const pending = gift.builds.find((b) => b.kind === "alteration" && b.state !== "ready" && b.state !== "failed");
  const lastFailed = [...gift.builds].reverse().find((b) => b.kind === "alteration" && b.state === "failed");
  const shownUrl = (version && versions.find((v) => v.id === version)?.deployUrl) || gift.liveUrl;
  const canAsk = key.length > 0 && gift.alterationsLeft > 0 && !pending && !!gift.liveUrl;

  if (!gift.liveUrl) {
    return (
      <section className="gift gift-wait">
        <p className="kicker">For {gift.recipient}</p>
        <h1>Still being made.</h1>
        <p className="muted">{gift.giver}'s gift is on the workbench. This page will open it the moment it's ready.</p>
      </section>
    );
  }

  if (!open) {
    return (
      <section className="gift gift-closed">
        <div className="note">
          <p className="kicker">For {gift.recipient}, from {gift.giver}</p>
          {gift.note && <p className="note-text">{gift.note}</p>}
          <button className="btn btn-primary" onClick={() => setOpen(true)} autoFocus>
            Open it
          </button>
        </div>
      </section>
    );
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!request.trim()) return;
    setAsking(true);
    setProblem(null);
    try {
      const g = await api.alter(id, request.trim(), key);
      restream(g);
      setRequest("");
      setVersion(null);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "The workshop couldn't take that change right now.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <section className="gift gift-open">
      <iframe key={shownUrl} className="gift-app" src={shownUrl} title={`${gift.spec.title}, made for ${gift.recipient}`} sandbox="allow-scripts allow-same-origin allow-forms" />
      <footer className="gift-bar">
        <p className="small">
          Made for you by {gift.giver} · built by an agent
        </p>
        {versions.length > 1 && (
          <div className="chips" role="group" aria-label="Versions">
            {versions.map((v, i) => (
              <button key={v.id} className="chip" aria-pressed={(version ?? versions[versions.length - 1].id) === v.id} onClick={() => setVersion(v.id)} title={v.request}>
                v{i + 1}
              </button>
            ))}
          </div>
        )}
        {pending && (
          <p className="small" aria-live="polite">
            Changing it: “{pending.request}” · {pending.state === "queued" ? "waiting for the bench" : pending.currentTask || pending.state}
            {pending.steps.length > 0 ? ` · ${pending.steps.length} steps` : ""}
          </p>
        )}
        {lastFailed && !pending && <p className="small problem">{lastFailed.error}</p>}
        {canAsk && (
          <form className="ask" onSubmit={ask}>
            <input className="input" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Ask for a change, in your own words" maxLength={400} aria-label="Ask for a change" />
            <button className="btn btn-primary" disabled={asking || request.trim().length < 3}>
              Ask
            </button>
            <span className="faint small">{gift.alterationsLeft} left</span>
          </form>
        )}
        {problem && <p className="problem small" role="alert">{problem}</p>}
      </footer>
    </section>
  );
}
