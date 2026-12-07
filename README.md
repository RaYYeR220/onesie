# Onesie

**One size fits one.** Onesie is a holiday gift that is a tiny piece of software made for exactly one person. You describe someone you love: your gran who does the crossword in pen and can never find her glasses, your friend who brews stouts and forgets when each batch went into the bottle. A Netlify Agent Runner then builds and deploys a small working app just for them, while you watch every step. They open a link, read your note, use their app, and ask for changes in their own words ("make the letters bigger"). Every change is a new version. The person who gets the gift becomes a builder too.

Live: **https://onesie-gift.netlify.app**

## What it feels like

1. **Describe.** Five short questions: who they are, what they love, the small thing that trips them up every day, a detail only the two of you would get, and how they get on with technology.
2. **Read the plan.** Netlify AI Gateway turns your answers into a short plan: the app's name, what it does, three features and the entries it starts with. You see exactly what the agent will build from before anything runs.
3. **Watch it get built.** A Netlify Agent Runner works on a real Netlify project. Each thing it does lands on your screen as it happens, then the finished app appears in place. A typical gift takes about a minute and costs a couple of credits.
4. **Wrap it.** You get a link. It opens with your note, then the app, full screen.
5. **They ask for changes.** The recipient can ask for two changes in plain words. Each one is a follow-up session on the same agent run, so the agent keeps the app's history and their saved data stays compatible. Every version stays openable.

## How it uses Netlify

| Primitive | What it does in Onesie |
|---|---|
| **Netlify Agent Runners** | The product. Every gift is a run started through the Agent Runners API on the workshop project; every change is a follow-up session on that run. Onesie reads the run's state, current task, result, credits and diff. |
| **Netlify Server** | The workshop. A long-lived Hono app keeps one build bench (one run at a time on the free plan), follows each run, streams progress to the giver over Server-Sent Events, publishes finished gifts and enforces the spending cap. |
| **Netlify AI Gateway** | Drafts the plan from the giver's answers and screens change requests, through the official Anthropic SDK with no keys in the code. |
| **Netlify Blobs** | Gifts, the queue, per-day limits and the spending ledger. |
| **Deploys API** | Every finished gift is published as its own draft deploy of the workshop project, with the gift security policy attached. |

## Architecture

```
 giver's browser                       onesie-gift (Netlify Server, Hono)                     Netlify
 ───────────────                       ──────────────────────────────────                     ───────
 answers ── POST /api/drafts ───────►  AI Gateway → plan (signed with HMAC) ◄──────────────   AI Gateway
 plan ───── POST /api/gifts ────────►  queue (Blobs, append-only keys)
                                       pump (waitUntil): one bench at a time
                                         start run ──────────────────────────────────────►   Agent Runners
                                         poll state / current_task / sessions ◄──────────     (workshop project)
 workshop ◄── SSE /events ──────────   steps trail, credits, timer
                                         run done → read run diff → fetch changed files
                                         from the run's preview → draft deploy + _headers ─►  Deploys API
                                         check: page loads, exact policy, no outside calls
 link /g/:id?k=…  ◄──────────────────  ready
 recipient asks ── POST /alterations ► screen (AI Gateway) → follow-up session ──────────►   same run
```

**Why Onesie republishes.** Agent Runner previews are served with Netlify's own framing policy and none of the workshop project's headers. So the agent builds and Onesie publishes: it reads which files the run changed, takes them from the run's preview, and deploys them as a draft deploy of the workshop project with an exact Content-Security-Policy. Each gift gets its own origin, so gifts never share storage, and it can be embedded in the gift page.

## Safety, in code rather than in a prompt

- **Only drafted plans reach the agent.** The plan is signed (HMAC) when it's drafted; a plan edited afterwards is refused.
- **The giver's words are data.** They go to the agent inside markers with a random per-request tag, with angle brackets stripped, and the agent is told to treat them as content only.
- **The workshop's rules** (`workshop/AGENTS.md`): one page, data saved on the device, no network, no outside links, kind content only.
- **The browser enforces the rules.** Every gift is served with `connect-src 'self'`, `script-src 'self'`, no frames, no plugins and no forms posting anywhere. Before a gift is handed over, Onesie checks that the deploy carries that policy word for word, that the page loads, and that its code reaches for no other site. Anything else fails closed.
- **Only the recipient can ask for changes.** The gift link carries a key, which is stored hashed. Change requests are screened before they reach the agent.
- **Spending is capped.** There's a monthly credit cap with an estimate reserved for every queued build, a queue limit and one new gift per person per day. When the cap is reached, new gifts pause and every existing gift keeps working.

## Run it

Needs Node 24+ and Netlify CLI 27.17+.

```sh
npm install
npm test                                   # 33 tests: queue, publishing, policy check, API
npm run dev                                # build, then `netlify dev` on :8890 (set RUNNER=scripted DRAFTER=fixed to work offline)
npm run dev:ui                             # Vite with hot reload on :5173, forwarding /api
```

Environment (see `.env.example`): `NETLIFY_AGENT_TOKEN`, `WORKSHOP_SITE_ID`, `WORKSHOP_SITE_NAME`, `WORKSHOP_DEPLOY_ID` (a deploy of `workshop/` that carries a source zip), `RUNNER_AGENT`, `RUNNER_MODEL`, `RUNNER_EFFORT`, `MONTHLY_CREDIT_CAP`, `EST_BUILD_CREDITS`, `MAX_QUEUE`, `DRAFT_SECRET`, `VISITOR_SALT`.

## Code map

| Path | What |
|---|---|
| `netlify/server/index.ts` | Netlify Server entry: wires the workshop, the runner, the publisher and the drafter |
| `server/workshop.ts` | Queue, the build loop, alterations, the hand-over check, the spending ledger |
| `server/runner.ts` | Agent Runners client (official `@netlify/api`) and a scripted runner for development |
| `server/publisher.ts` | Turns a finished run into a published gift |
| `server/spec.ts` | Plan drafting and change screening through AI Gateway |
| `server/prompt.ts` | The agent prompt and the change prompt |
| `server/app.ts` | HTTP API and the live event stream |
| `src/` | The site: landing, interview, workshop, gift page, window |
| `workshop/` | The blank gift the agent starts from: rules, design kit, storage helper, policy |

## Honest limits

- On the free plan there is one build bench, so gifts queue during busy moments.
- Agent output varies. Most gifts are lovely; when one doesn't load or breaks the rules, the workshop holds it back and says so instead of handing over something broken.
- Gifts keep their data in the recipient's browser. Clearing site data clears the app's entries.
- The landing page's animation is an illustration of a run; the gifts in the window are real.

## License

MIT
