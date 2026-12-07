# Reviewing Onesie in five minutes

Live: **https://onesie-gift.netlify.app** · no login, nothing to install, nothing to pay.

## 1. Open a real gift (30 seconds)

Go to **https://onesie-gift.netlify.app/window**. Every card is a real gift, built by a Netlify Agent Runner for one person and published by Onesie; the card is the actual app, running. Open one: you get the giver's note first, then the app full screen. Use it: it saves on your device.

## 2. Make one and watch it get built (about two minutes)

Press **Make a gift**, answer the five questions about someone you know, and read the plan the agent will build from (drafted by Netlify AI Gateway). Press **Send it to the workshop**. On the workshop page you'll see the run's state, each thing the agent does as it happens, the timer and, at the end, the credits it used, then the finished app appears in the phone frame. You get a gift link with a key in it.

## 3. Be the recipient and ask for a change (about 30 seconds)

Open the gift link, press **Open it**, then type a change in your own words at the top ("make the letters bigger", "add a field for the hop varieties"). It runs as a follow-up session on the same agent run; when it's done the app reloads as **v2**, and the earlier version stays one click away.

## What to look for

| Claim | Where to see it |
|---|---|
| Agent Runners is the product, not the build tool | Every gift and every change is a run or a session started at runtime (`server/runner.ts`, `server/workshop.ts`). |
| Live, honest progress | The workshop page streams the run's own `current_task` lines over Server-Sent Events from Netlify Server (`server/app.ts`). |
| The recipient becomes a builder | Changes are follow-up sessions on the same run; versions stay openable (`/g/:id`). |
| Every gift is checked before anyone sees it | A gift is handed over only if its deploy loads, carries the exact security policy and reaches for no other site (`server/workshop.ts` → `check`, `lockedDown`, `scan`). Otherwise it fails closed with a plain message. |
| Spending is bounded | Monthly credit cap with reserved estimates, queue limit, one gift per person per day; `/api/status` shows the live numbers. |
| Cheap enough to give | A typical gift takes about 70 seconds and 2–3 credits; a change about 25 seconds and under 1 credit (shown on each card and receipt). |

## Re-run the evidence

- `npm test`: 36 tests covering the queue, the busy-bench and out-of-credits paths, the hand-over check, the exact policy match, publishing, the API, signed plans and the recipient key.
- `curl https://onesie-gift.netlify.app/api/status` shows the month's spend and how many gifts of making time are left.

## Honest limits

- One build bench on the free plan, so gifts queue at busy moments.
- Agent output varies; a gift that fails the check is held back rather than handed over.
- The landing page's layered animation is an illustration; the window is real.
