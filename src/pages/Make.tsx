import { useEffect, useState } from "react";
import { api, ApiError, mine, type Answers, type Spec, type Status } from "../api.ts";
import { navigate } from "../router.tsx";

const RELATIONS = ["Gran", "Grandad", "Mum", "Dad", "Partner", "Sister", "Brother", "Friend", "Aunt", "Uncle", "Colleague"];
const TECH: { value: Answers["tech"]; label: string; hint: string }[] = [
  { value: "barely", label: "Barely texts", hint: "One screen, big and clear" },
  { value: "gets-by", label: "Gets by", hint: "Simple and friendly" },
  { value: "tinkerer", label: "Loves gadgets", hint: "A little depth is fine" },
];

type Step = "who" | "loves" | "snag" | "joke" | "tech" | "from" | "draft";
const ORDER: Step[] = ["who", "loves", "snag", "joke", "tech", "from", "draft"];

export function Make() {
  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<Step>("who");
  const [a, setA] = useState<Answers>({ recipient: "", relationship: "", loves: "", snag: "", inJoke: "", tech: "gets-by", giver: "", note: "" });
  const [draft, setDraft] = useState<{ spec: Spec; signature: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [showInWindow, setShowInWindow] = useState(true);

  useEffect(() => {
    api.status().then(setStatus).catch(() => setStatus(null));
  }, []);

  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((p) => ({ ...p, [k]: v }));
  const i = ORDER.indexOf(step);
  const next = () => setStep(ORDER[Math.min(i + 1, ORDER.length - 1)]);
  const back = () => setStep(ORDER[Math.max(i - 1, 0)]);

  const canNext: Record<Step, boolean> = {
    who: a.recipient.trim().length > 0 && a.relationship.trim().length > 0,
    loves: a.loves.trim().length > 2,
    snag: a.snag.trim().length > 2,
    joke: true,
    tech: true,
    from: a.giver.trim().length > 0,
    draft: !!draft,
  };

  async function makeDraft() {
    setBusy(true);
    setProblem(null);
    setDraft(null);
    try {
      const r = await api.draft({ ...a, inJoke: a.inJoke?.trim() || undefined, note: a.note?.trim() || undefined });
      if (r.ok) setDraft({ spec: r.spec, signature: r.signature });
      else setProblem(r.message);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!draft) return;
    setBusy(true);
    setProblem(null);
    try {
      const answers = { ...a, inJoke: a.inJoke?.trim() || undefined, note: a.note?.trim() || undefined };
      const r = await api.create(answers, draft.spec, draft.signature, showInWindow);
      mine.add({ id: r.gift.id, giverToken: r.giverToken, recipientKey: r.recipientKey, recipient: a.recipient });
      navigate(`/make/${r.gift.id}`);
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "The workshop couldn't take the gift. Try again in a moment.");
      setBusy(false);
    }
  }

  if (status && !status.open) {
    return (
      <section className="make make-closed">
        <h1>The workshop is resting.</h1>
        <p className="muted">
          {status.reason === "budget"
            ? "This month's making time is used up. Every gift already made still opens, and the window is full of them."
            : "The queue is full right now. Try again in a few minutes."}
        </p>
        <a className="btn btn-ghost" href="/window">See gifts in the window</a>
      </section>
    );
  }

  return (
    <section className="make" aria-live="polite">
      <ol className="make-progress" aria-label="Steps">
        {ORDER.map((s, n) => (
          <li key={s} aria-current={s === step ? "step" : undefined} data-done={n < i || undefined} />
        ))}
      </ol>

      {step === "who" && (
        <Question title="Who's it for?" hint="First name, and who they are to you.">
          <input className="input input-big" aria-label="Their first name" placeholder="Mabel" maxLength={40} value={a.recipient} onChange={(e) => set("recipient", e.target.value)} autoFocus />
          <div className="chips" role="group" aria-label="Who they are to you">
            {RELATIONS.map((r) => (
              <button key={r} type="button" className="chip" aria-pressed={a.relationship === r.toLowerCase()} onClick={() => set("relationship", r.toLowerCase())}>
                {r}
              </button>
            ))}
          </div>
        </Question>
      )}
      {step === "loves" && (
        <Question title={`What does ${a.recipient || "they"} love doing?`} hint="The thing they'd happily do every day.">
          <textarea className="input" rows={3} maxLength={280} placeholder="Crosswords, every morning, in pen" value={a.loves} onChange={(e) => set("loves", e.target.value)} autoFocus />
        </Question>
      )}
      {step === "snag" && (
        <Question title="What small thing trips them up?" hint="A little daily snag an app could take off their hands.">
          <textarea className="input" rows={3} maxLength={280} placeholder="Loses her reading glasses" value={a.snag} onChange={(e) => set("snag", e.target.value)} autoFocus />
        </Question>
      )}
      {step === "joke" && (
        <Question title="Anything only the two of you would get?" hint="Optional. A nickname, a running joke, a shared memory.">
          <textarea className="input" rows={2} maxLength={280} placeholder="She calls the crossword 'the daily battle'" value={a.inJoke} onChange={(e) => set("inJoke", e.target.value)} autoFocus />
        </Question>
      )}
      {step === "tech" && (
        <Question title={`How does ${a.recipient || "they"} get on with tech?`} hint="So the app fits their hands.">
          <div className="options" role="radiogroup">
            {TECH.map((t) => (
              <button key={t.value} type="button" role="radio" aria-checked={a.tech === t.value} className="option" onClick={() => set("tech", t.value)}>
                <strong>{t.label}</strong>
                <span>{t.hint}</span>
              </button>
            ))}
          </div>
        </Question>
      )}
      {step === "from" && (
        <Question title="Who's it from?" hint="Your name, and a short note they'll read first.">
          <input className="input input-big" aria-label="Your first name" placeholder="Sam" maxLength={40} value={a.giver} onChange={(e) => set("giver", e.target.value)} autoFocus />
          <textarea className="input" rows={2} maxLength={400} placeholder="For your mornings." aria-label="Your note" value={a.note} onChange={(e) => set("note", e.target.value)} />
        </Question>
      )}
      {step === "draft" && (
        <div className="draft">
          {!draft && !busy && (
            <Question title="Ready to draft it?" hint="The workshop turns your answers into a plan you can read before anything is built.">
              <button className="btn btn-primary" onClick={makeDraft}>Draft {a.recipient}'s app</button>
            </Question>
          )}
          {busy && !draft && (
            <p className="drafting">
              <i /> Drafting a plan from your answers…
            </p>
          )}
          {draft && (
            <article className="plan" aria-label="The plan the agent will receive">
              <span className="kicker">The plan · exactly what the agent builds from</span>
              <h2>{draft.spec.title}</h2>
              <p>{draft.spec.purpose}</p>
              <ul>
                {draft.spec.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="muted small">Starts with: {draft.spec.examples.join(" · ")}</p>
              <label className="check">
                <input type="checkbox" checked={showInWindow} onChange={(e) => setShowInWindow(e.target.checked)} />
                Show it in the window when it's done (first name only)
              </label>
              <div className="row">
                <button className="btn btn-primary" onClick={send} disabled={busy}>
                  Send it to the workshop
                </button>
                <button className="btn btn-quiet" onClick={makeDraft} disabled={busy}>
                  Draft again
                </button>
              </div>
              {status && (
                <p className="muted small">
                  One workbench on the free plan{status.queueLength > 0 ? ` · ${status.queueLength} ahead of you` : ""} · about {status.giftsLeft} gifts of making time left this month
                </p>
              )}
            </article>
          )}
        </div>
      )}

      {problem && <p className="problem" role="alert">{problem}</p>}

      {step !== "draft" && (
        <div className="row make-nav">
          {i > 0 && <button className="btn btn-quiet" onClick={back}>Back</button>}
          <button className="btn btn-primary" onClick={next} disabled={!canNext[step]}>
            {step === "joke" && !a.inJoke?.trim() ? "Skip" : "Next"}
          </button>
        </div>
      )}
    </section>
  );
}

function Question(props: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="question">
      <h1>{props.title}</h1>
      <p className="muted">{props.hint}</p>
      <div className="answer">{props.children}</div>
    </div>
  );
}
