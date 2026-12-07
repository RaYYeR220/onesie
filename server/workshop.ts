import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { makeAlterationPrompt, makePrompt } from "./prompt.ts";
import { GIFT_POLICY } from "./policy.ts";
import type { Publisher } from "./publisher.ts";
import type { Runner } from "./runner.ts";
import type { Store } from "./store.ts";
import type { Active, Answers, Build, BuildState, Gift, Job, PublicGift, Spec } from "./types.ts";

export interface WorkshopOptions {
  store: Store;
  runner: Runner;
  publisher: Publisher;
  /** Credits we allow agent sessions to spend per calendar month. */
  monthlyCap: number;
  /** What we reserve for each queued or running build before its real cost is known. */
  estimatePerBuild: number;
  maxQueue?: number;
  /** One new gift per visitor per day. */
  dailyLimit?: boolean;
  alterationsPerGift?: number;
  pollMs?: number;
  maxBuildMs?: number;
  maxDeployWaitMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Fetches a finished deploy; used to check the gift really loads before anyone is told it's ready. */
  fetchText?: (url: string) => Promise<{ status: number; text: string; csp?: string }>;
}

export type ClosedReason = "budget" | "queue" | "daily" | "alterations" | "busy" | "not-ready" | "unauthorized";

export class IntakeClosed extends Error {
  reason: ClosedReason;

  constructor(reason: ClosedReason) {
    super(reason);
    this.reason = reason;
  }
}

type Listener = (g: PublicGift) => void;

const TERMINAL_FAIL = new Set(["error", "cancelled", "interrupted", "archived"]);

export class Workshop {
  private listeners = new Map<string, Set<Listener>>();
  private pumping: Promise<void> | null = null;
  private o: Required<Omit<WorkshopOptions, "store" | "runner" | "publisher">> & Pick<WorkshopOptions, "store" | "runner" | "publisher">;

  constructor(opts: WorkshopOptions) {
    this.o = {
      maxQueue: 8,
      dailyLimit: true,
      alterationsPerGift: 2,
      pollMs: 4000,
      maxBuildMs: 15 * 60_000,
      maxDeployWaitMs: 6 * 60_000,
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      fetchText: async (url) => {
        const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(10_000) });
        return { status: res.status, text: await res.text(), csp: res.headers.get("content-security-policy") ?? undefined };
      },
      ...opts,
    };
  }

  // ---------- intake ----------

  async status() {
    const month = monthOf(this.o.now());
    const [spent, jobs, active] = await Promise.all([this.o.store.spent(month), this.o.store.queued(), this.o.store.getActive()]);
    const reserved = (jobs.length + (active ? 1 : 0)) * this.o.estimatePerBuild;
    const headroom = this.o.monthlyCap - spent - reserved;
    const budgetOpen = headroom >= this.o.estimatePerBuild;
    const queueOpen = jobs.length < this.o.maxQueue;
    return {
      open: budgetOpen && queueOpen,
      reason: !budgetOpen ? ("budget" as const) : !queueOpen ? ("queue" as const) : null,
      month,
      spent: round(spent),
      cap: this.o.monthlyCap,
      giftsLeft: Math.max(0, Math.floor(headroom / this.o.estimatePerBuild)),
      queueLength: jobs.length + (active ? 1 : 0),
      building: active ? active.giftId : null,
    };
  }

  async create(answers: Answers, spec: Spec, opts: { visitor: string; showInWindow: boolean }) {
    const s = await this.status();
    if (!s.open) throw new IntakeClosed(s.reason ?? "budget");
    if (this.o.dailyLimit && !(await this.o.store.takeDailySlot(dayOf(this.o.now()), opts.visitor))) {
      throw new IntakeClosed("daily");
    }

    const token = randomBytes(18).toString("base64url");
    const recipientKey = randomBytes(12).toString("base64url");
    const now = this.o.now();
    const build: Build = { id: newId(), kind: "make", state: "queued", queuedAt: now, steps: [] };
    const gift: Gift = {
      id: newId(),
      createdAt: now,
      answers,
      spec,
      builds: [build],
      alterationsLeft: this.o.alterationsPerGift,
      showInWindow: opts.showInWindow,
      giverTokenHash: hash(token),
      recipientKeyHash: hash(recipientKey),
    };
    await this.o.store.putGift(gift);
    await this.o.store.enqueue({ giftId: gift.id, buildId: build.id, queuedAt: now });
    return { gift: await this.view(gift), giverToken: token, recipientKey };
  }

  /** Throws the reason a change can't be requested right now; returns the gift when it can. */
  async canAlter(giftId: string, key: string): Promise<Gift | null> {
    const gift = await this.o.store.getGift(giftId);
    if (!gift) return null;
    if (!sameHash(gift.recipientKeyHash, key)) throw new IntakeClosed("unauthorized");
    if (!gift.liveUrl || !gift.runId) throw new IntakeClosed("not-ready");
    if (gift.alterationsLeft <= 0) throw new IntakeClosed("alterations");
    if (gift.builds.some((b) => !isDone(b.state))) throw new IntakeClosed("busy");
    const s = await this.status();
    if (!s.open) throw new IntakeClosed(s.reason ?? "budget");
    return gift;
  }

  async alter(giftId: string, request: string, key: string) {
    const gift = await this.canAlter(giftId, key);
    if (!gift) return null;

    const now = this.o.now();
    const build: Build = { id: newId(), kind: "alteration", request: request.slice(0, 400), state: "queued", queuedAt: now, steps: [] };
    gift.builds.push(build);
    gift.alterationsLeft -= 1;
    await this.o.store.putGift(gift);
    await this.o.store.enqueue({ giftId: gift.id, buildId: build.id, queuedAt: now });
    const v = await this.view(gift);
    this.emit(v);
    return v;
  }

  async setShowInWindow(giftId: string, token: string, show: boolean) {
    const gift = await this.o.store.getGift(giftId);
    if (!gift || !sameHash(gift.giverTokenHash, token)) return false;
    gift.showInWindow = show;
    await this.o.store.putGift(gift);
    return true;
  }

  async get(giftId: string) {
    const gift = await this.o.store.getGift(giftId);
    return gift ? this.view(gift) : null;
  }

  async window(limit = 24) {
    const ids = await this.o.store.listGiftIds();
    const gifts = (await Promise.all(ids.map((id) => this.o.store.getGift(id)))).filter(
      (g): g is Gift => !!g && g.showInWindow && !!g.liveUrl,
    );
    gifts.sort((a, b) => b.createdAt - a.createdAt);
    return Promise.all(gifts.slice(0, limit).map((g) => this.view(g)));
  }

  // ---------- live updates ----------

  subscribe(giftId: string, fn: Listener) {
    let set = this.listeners.get(giftId);
    if (!set) this.listeners.set(giftId, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) this.listeners.delete(giftId);
    };
  }

  private emit(v: PublicGift) {
    for (const fn of this.listeners.get(v.id) ?? []) {
      try {
        fn(v);
      } catch {
        // A closed stream must not stop the others.
      }
    }
  }

  // ---------- the build loop ----------

  /** Runs builds one at a time until the queue is empty. Safe to call on every request. */
  kick(): Promise<void> {
    if (!this.pumping) {
      this.pumping = this.pump().finally(() => {
        this.pumping = null;
      });
    }
    return this.pumping;
  }

  private async pump() {
    for (;;) {
      let active = await this.o.store.getActive();
      if (!active) {
        const jobs = await this.o.store.queued();
        if (jobs.length === 0) return;
        const job = jobs[0];
        const claimed = await this.o.store.claimActive({ giftId: job.giftId, buildId: job.buildId, startedAt: this.o.now() });
        if (!claimed) continue;
        await this.o.store.dequeue(job.key);
        active = await this.startJob(job);
        if (!active) continue;
        await this.emitQueue();
      }
      const finished = await this.poll(active);
      if (finished) {
        await this.o.store.releaseActive();
        await this.emitQueue();
        continue;
      }
      await this.o.sleep(this.o.pollMs);
    }
  }

  private async startJob(job: Job): Promise<Active | null> {
    const gift = await this.o.store.getGift(job.giftId);
    const build = gift?.builds.find((b) => b.id === job.buildId);
    if (!gift || !build) {
      await this.o.store.releaseActive();
      return null;
    }
    build.state = "starting";
    build.startedAt = this.o.now();
    await this.save(gift);
    try {
      if (build.kind === "make") {
        const { runId } = await this.o.runner.start(makePrompt(gift.answers, gift.spec));
        gift.runId = runId;
      } else {
        const { sessionId } = await this.o.runner.followUp(gift.runId!, makeAlterationPrompt(gift.answers.recipient, build.request ?? ""));
        build.sessionId = sessionId;
      }
      await this.save(gift);
      const active: Active = { giftId: gift.id, buildId: build.id, runId: gift.runId, startedAt: build.startedAt };
      await this.o.store.updateActive(active);
      return active;
    } catch (err) {
      if (benchBusy(err)) {
        // Another run still holds the plan's single bench: wait in line instead of failing.
        build.state = "queued";
        build.startedAt = undefined;
        await this.save(gift);
        await this.o.store.enqueue({ giftId: gift.id, buildId: build.id, queuedAt: build.queuedAt });
        await this.o.store.releaseActive();
        await this.o.sleep(this.o.pollMs * 2);
        return null;
      }
      await this.fail(gift, build, explain(err));
      await this.save(gift);
      await this.o.store.releaseActive();
      return null;
    }
  }

  /** Returns true when the build reached a final state. */
  private async poll(active: Active): Promise<boolean> {
    const gift = await this.o.store.getGift(active.giftId);
    const build = gift?.builds.find((b) => b.id === active.buildId);
    if (!gift || !build) return true;
    if (isDone(build.state)) return true;
    if (!active.runId && !(build.kind === "alteration" && gift.runId)) {
      // The bench was claimed and the run is still being started (possibly by another instance).
      if (this.o.now() - active.startedAt < 120_000) return false;
      await this.fail(gift, build, "The maker never started, so the workshop let the next gift go.");
      await this.save(gift);
      return true;
    }
    const runId = (active.runId ?? gift.runId)!;

    let snap;
    try {
      snap = await this.o.runner.snapshot(runId);
    } catch (err) {
      if ((err as { status?: number })?.status === 404) {
        await this.fail(gift, build, "The maker's workbench disappeared, so this build was stopped.");
        await this.save(gift);
        return true;
      }
      if (this.o.now() - active.startedAt > this.o.maxBuildMs) {
        await this.fail(gift, build, explain(err));
        await this.save(gift);
        return true;
      }
      return false;
    }

    const session = snap.session;
    // Right after an alteration starts, the newest session can still be the previous one.
    const ours = session && (build.kind === "make" ? true : session.id === build.sessionId);
    if (ours && session) {
      if (build.kind === "make" && !build.sessionId) build.sessionId = session.id;
      if (session.steps.length) build.steps = session.steps;
      else if (snap.currentTask) {
        // The run reports what it's doing as one moving line; keep each new line as a step.
        const title = tidyTask(snap.currentTask);
        if (title && build.steps[build.steps.length - 1]?.title !== title) build.steps = [...build.steps, { title }];
      }
      build.currentTask = snap.currentTask ? tidyTask(snap.currentTask) : undefined;

      for (const p of session.pendingInteractions) {
        try {
          await this.o.runner.answer(runId, session.id, p.refId, p.questions);
        } catch {
          // If answering fails the build simply times out below.
        }
      }
    }

    const elapsed = this.o.now() - active.startedAt;
    const sessionState = ours ? session!.state : "new";

    if (ours && TERMINAL_FAIL.has(sessionState)) {
      await this.finish(gift, build, session!.credits);
      await this.fail(gift, build, "The maker ran into a problem and stopped.");
      await this.save(gift);
      return true;
    }

    if (ours && sessionState === "done") {
      const url = session!.deployUrl;
      if (!url || snap.previewState !== "ready") {
        build.state = "deploying";
        if (elapsed > this.o.maxBuildMs + this.o.maxDeployWaitMs) {
          await this.finish(gift, build, session!.credits);
          await this.fail(gift, build, "The gift was made but its page never went live.");
          await this.save(gift);
          return true;
        }
        await this.save(gift);
        return false;
      }
      build.state = "checking";
      await this.save(gift);
      let published: string;
      try {
        published = (await this.o.publisher.publish(runId, url, `${gift.spec.title} for ${gift.answers.recipient} (${build.kind})`)).url;
      } catch {
        await this.finish(gift, build, session!.credits);
        await this.fail(gift, build, "The gift was made but couldn't be wrapped. The workshop held it back.");
        await this.save(gift);
        return true;
      }
      build.deployUrl = published;
      await this.save(gift);
      const check = await this.check(published);
      await this.finish(gift, build, session!.credits);
      if (check.ok) {
        build.state = "ready";
        build.summary = session!.result;
        gift.liveUrl = published;
        if (check.title) gift.spec = { ...gift.spec, title: check.title };
      } else {
        await this.fail(gift, build, check.reason);
      }
      await this.save(gift);
      return true;
    }

    if (elapsed > this.o.maxBuildMs) {
      try {
        await this.o.runner.stop(runId);
      } catch {}
      await this.finish(gift, build, session?.credits);
      await this.fail(gift, build, "The maker took too long, so the workshop stopped it.");
      await this.save(gift);
      return true;
    }

    build.state = ours && (sessionState === "running" || sessionState === "await_input") ? "building" : "starting";
    await this.save(gift);
    return false;
  }

  private async check(url: string): Promise<{ ok: true; title?: string } | { ok: false; reason: string }> {
    try {
      const page = await this.o.fetchText(url);
      if (page.status !== 200 || !page.text.includes('name="onesie-gift"')) {
        return { ok: false, reason: "The finished page didn't load, so it wasn't handed over." };
      }
      if (!lockedDown(page.csp)) {
        return { ok: false, reason: "The finished page lost its safety lock, so the workshop held it back." };
      }
      const scan = await this.scan(url);
      if (!scan.ok) return scan;
      return { ok: true, title: await this.readTitle(url) };
    } catch {
      return { ok: false, reason: "The finished page didn't load, so it wasn't handed over." };
    }
  }

  /** The gift page may only use its own files: refuse anything that reaches for another site. */
  private async scan(url: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    try {
      const js = await this.o.fetchText(new URL("app/app.js", url.endsWith("/") ? url : `${url}/`).toString());
      if (js.status !== 200) return { ok: false, reason: "The finished app was missing its code, so it wasn't handed over." };
      const outside = js.text.match(/(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi);
      if (outside || /\b(?:eval|Function)\s*\(|document\.cookie|<iframe/i.test(js.text)) {
        return { ok: false, reason: "The finished app tried to reach outside itself, so the workshop held it back." };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "The finished app couldn't be checked, so it wasn't handed over." };
    }
  }

  private async readTitle(url: string): Promise<string | undefined> {
    try {
      const meta = await this.o.fetchText(new URL("gift.json", url.endsWith("/") ? url : `${url}/`).toString());
      const data = JSON.parse(meta.text);
      const title = typeof data?.title === "string" ? data.title.trim().slice(0, 48) : "";
      return title || undefined;
    } catch {
      return undefined;
    }
  }

  private async finish(gift: Gift, build: Build, credits: number | undefined) {
    build.doneAt = this.o.now();
    build.currentTask = undefined;
    const spend = typeof credits === "number" ? credits : this.o.estimatePerBuild;
    build.credits = round(spend);
    await this.o.store.recordSpend(monthOf(this.o.now()), build.sessionId ?? build.id, spend);
  }

  private async fail(gift: Gift, build: Build, reason: string) {
    build.state = "failed";
    build.error = reason;
    build.doneAt ??= this.o.now();
    build.currentTask = undefined;
    if (build.kind === "alteration") {
      // A failed change doesn't use up one of the recipient's changes.
      gift.alterationsLeft = Math.min(this.o.alterationsPerGift, gift.alterationsLeft + 1);
    }
  }

  private async save(gift: Gift) {
    await this.o.store.putGift(gift);
    this.emit(await this.view(gift));
  }

  private async emitQueue() {
    const jobs = await this.o.store.queued();
    const seen = new Set<string>();
    for (const j of jobs) {
      if (seen.has(j.giftId) || !this.listeners.has(j.giftId)) continue;
      seen.add(j.giftId);
      const g = await this.o.store.getGift(j.giftId);
      if (g) this.emit(await this.view(g, jobs));
    }
  }

  private async view(g: Gift, jobs?: Job[]): Promise<PublicGift> {
    const queue = jobs ?? (await this.o.store.queued());
    const idx = queue.findIndex((j) => j.giftId === g.id);
    const active = await this.o.store.getActive();
    const ahead = idx < 0 ? null : idx + (active && active.giftId !== g.id ? 1 : 0);
    return {
      id: g.id,
      createdAt: g.createdAt,
      recipient: g.answers.recipient,
      giver: g.answers.giver,
      relationship: g.answers.relationship,
      note: g.answers.note,
      spec: g.spec,
      builds: g.builds,
      liveUrl: g.liveUrl,
      alterationsLeft: g.alterationsLeft,
      queuePosition: ahead,
    };
  }
}


/**
 * The browser enforces the policy; here we only refuse to hand over a deploy that no
 * longer carries it word for word. Anything else (a weaker policy, a second header,
 * an extra directive) fails closed.
 */
export { GIFT_POLICY };

export function lockedDown(csp: string | undefined): boolean {
  if (!csp) return false;
  const norm = (p: string) => p.split(";").map((d) => d.trim().replace(/\s+/g, " ")).filter(Boolean).join("; ");
  return norm(csp) === norm(GIFT_POLICY);
}

export function tidyTask(t: string): string {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > 84 ? `${one.slice(0, 82).trimEnd()}…` : one;
}

function isDone(s: BuildState) {
  return s === "ready" || s === "failed";
}

/** A 429 that means "one run at a time", as opposed to running out of credits. */
function benchBusy(err: unknown): boolean {
  const e = err as { status?: number; message?: string; json?: { code?: string; message?: string }; data?: { code?: string } };
  if (e?.status !== 429) return false;
  const text = `${e.message ?? ""} ${e.json?.code ?? ""} ${e.json?.message ?? ""} ${e.data?.code ?? ""}`;
  return !/credit/i.test(text);
}

function explain(err: unknown): string {
  const status = (err as { status?: number })?.status;
  const msg = String((err as Error)?.message ?? err);
  if (status === 429 || /credit/i.test(msg)) return "The workshop is out of making time right now. Try again later.";
  if (status === 403) return "The workshop isn't allowed to start a maker right now.";
  return "The maker couldn't start. Try again in a little while.";
}

export function hash(s: string) {
  return createHash("sha256").update(s).digest("base64url");
}

function sameHash(stored: string, candidate: string) {
  const a = Buffer.from(stored);
  const b = Buffer.from(hash(candidate ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function newId() {
  return randomBytes(9).toString("base64url").replace(/[-_]/g, "x");
}

export function monthOf(t: number) {
  return new Date(t).toISOString().slice(0, 7);
}

export function dayOf(t: number) {
  return new Date(t).toISOString().slice(0, 10);
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
