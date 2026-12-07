import { useEffect, useRef, useState } from "react";
import { api, type PublicGift } from "../api.ts";
import { mountExploded } from "../hero/exploded.ts";
import { Link } from "../router.tsx";

export function Landing() {
  const obj = useRef<HTMLDivElement>(null);
  const [gifts, setGifts] = useState<PublicGift[]>([]);

  useEffect(() => (obj.current ? mountExploded(obj.current) : undefined), []);
  useEffect(() => {
    api.window().then((g) => setGifts(g.slice(0, 6))).catch(() => setGifts([]));
  }, []);

  return (
    <>
      <section className="hero">
        <div className="copy">
          <h1 className="rv d1">Give someone an app made only for them.</h1>
          <p className="sub rv d2">
            Tell us about one person. A Netlify agent builds their app one layer at a time while you watch, then you send it as a link they can
            open, use and ask to change.
          </p>
          <div className="ctas rv d3">
            <Link to="/make" className="btn primary">Make a gift</Link>
            <Link to="/window" className="btn ghost">Open a gift</Link>
          </div>
          <p className="proof rv d4">
            <i />
            Built live by Netlify Agent Runners · every gift is a real deploy
          </p>
        </div>

        <div className="obj rv d5" ref={obj} aria-label="Replay of an agent run building a gift, one layer per step">
          <div className="scene" id="scene">
            <div className="stack" id="stack">
              <div className="layer l1" />
              <div className="layer l2" />
              <div className="layer l3" />
              <div className="layer l4" />
              <div className="layer l5" />
              <div className="layer l6" />
              <div className="layer fin" />
            </div>
            <svg className="leaders" id="leaders" aria-hidden="true" />
            <div id="labs" />
            <div className="receipt">
              <span className="seal">
                <i />
                preview_state: ready
              </span>
              <h4 id="rTitle">Clue Pal, made for Mabel.</h4>
              <p id="rcpt">built in 7m 40s · 11.2 credits · 6 steps</p>
              <Link to="/make" className="wrapbtn">
                <span>
                  Wrap it for <span id="who2">Mabel</span>
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <div className="ohead">
            <span className="dot" id="appDot" />
            <span>
              <b id="appName">Clue Pal</b> for <span id="who">Mabel</span>
            </span>
            <span className="state" id="state" data-s="running">
              <i />
              <span id="stateTxt">running</span>
            </span>
            <span className="meta">
              step <b id="stepN">2</b>/6 · <b id="credits">1.8</b> credits
            </span>
          </div>
          <div className="mstep" id="mstep" />
          <div className="otask">
            <span className="k" id="taskK">current_task</span>
            <span className="v" id="task" />
          </div>
          <p className="faint small" style={{ marginTop: 14 }}>
            An illustration of a run. Every gift in the window was built for real.
          </p>
        </div>
      </section>

      <section className="verbs" id="how">
        <div className="vgrid">
          <div className="vb io in">
            <span className="n">01</span>
            <h3>Describe</h3>
            <p>A few questions about one person: who they are, what they love, what trips them up, how they get on with tech.</p>
          </div>
          <div className="vb io in">
            <span className="n">02</span>
            <h3>Watch it get built</h3>
            <p>A Netlify Agent Runner writes, styles and deploys their app. Every step lands on your screen as it happens.</p>
          </div>
          <div className="vb io in">
            <span className="n">03</span>
            <h3>They unwrap it and ask</h3>
            <p>They open a link, use the app, and ask for changes in plain words. Each change is a new version. Now they build too.</p>
          </div>
        </div>
      </section>

      {gifts.length > 0 && (
        <section className="strip">
          <h2>In the window</h2>
          <p className="lead">Real gifts, each made for one person. Open any of them and use it.</p>
          <ul className="window-grid">
            {gifts.map((g) => (
              <li key={g.id}>
                <Link to={`/g/${g.id}`} className="window-card">
                  <span className="t">
                    <i style={{ background: g.spec.accent }} />
                    {g.spec.title}
                  </span>
                  <span className="who">
                    for {g.recipient}, {g.relationship}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="how">
        <h2>What happens when you press Make</h2>
        <dl>
          <div>
            <dt>Your answers become a plan you can read.</dt>
            <dd>
              Netlify AI Gateway turns your answers into a short plan: the app's name, what it does, three features and its first entries. You see it
              before anything is built, and only a plan drafted here can go to the workshop.
            </dd>
          </div>
          <div>
            <dt>An agent builds it on a real Netlify project.</dt>
            <dd>
              Onesie starts a Netlify Agent Runner on a small workshop project with strict rules: one page, data saved on their device, no network.
              Netlify Server runs the queue (one bench at a time on the free plan), follows the run and streams every step to your screen.
            </dd>
          </div>
          <div>
            <dt>It's checked before it's handed over.</dt>
            <dd>
              When the deploy preview is ready, Onesie opens it, confirms it loads and that it still carries the workshop's security policy, which
              stops the page from talking to any other site. Only then does the link go live.
            </dd>
          </div>
          <div>
            <dt>Changes are new versions, not new apps.</dt>
            <dd>
              When they ask for a change, it goes to the same agent run as a follow-up session, so the agent keeps the app's history and their saved
              data. Every gift gets two changes, and every version stays openable.
            </dd>
          </div>
        </dl>
      </section>
      <footer>
        <span>Onesie · One size fits one</span>
        <span>Made for Netlify Unwrapped</span>
      </footer>
    </>
  );
}
