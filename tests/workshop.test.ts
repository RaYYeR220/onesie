import { describe, expect, it } from "vitest";

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors *";
import { PassThroughPublisher } from "../server/publisher.ts";
import { ScriptedRunner } from "../server/runner.ts";
import { MemoryStore } from "../server/store.ts";
import type { Answers, PublicGift, Spec } from "../server/types.ts";
import { IntakeClosed, Workshop } from "../server/workshop.ts";

const answers: Answers = {
  recipient: "Gran",
  relationship: "grandmother",
  loves: "crosswords, her garden",
  snag: "loses her reading glasses",
  tech: "barely",
  giver: "Tom",
  note: "Merry Christmas!",
};
const spec: Spec = {
  title: "Gran's Glasses",
  purpose: "Remembers where Gran last put her glasses.",
  features: ["One tap to log a spot", "Shows the last three spots", "Big buttons"],
  examples: ["Kitchen windowsill", "Crossword table", "Garden bench"],
  accent: "#9a3412",
};

function rig(over: Partial<ConstructorParameters<typeof Workshop>[0]> = {}) {
  let t = Date.UTC(2026, 11, 6, 12);
  const clock = { now: () => t };
  const store = new MemoryStore();
  const runner = new ScriptedRunner({ stepMs: 1000, deployBase: "https://gift.test", now: clock.now, failOn: /FAILME/ });
  const fetched: string[] = [];
  const ws = new Workshop({
    store,
    runner,
    publisher: new PassThroughPublisher(),
    monthlyCap: 100,
    estimatePerBuild: 20,
    pollMs: 1000,
    now: clock.now,
    sleep: async (ms) => {
      t += ms;
    },
    fetchText: async (url) => {
      fetched.push(url);
      if (url.endsWith("gift.json")) return { status: 200, text: JSON.stringify({ title: "Where Are My Glasses" }) };
      if (url.endsWith("app/app.js")) return { status: 200, text: "export const x = 1;" };
      return { status: 200, text: '<html><meta name="onesie-gift" content="1"></html>', csp: CSP };
    },
    ...over,
  });
  return { ws, store, runner, fetched, advance: (ms: number) => (t += ms) };
}

describe("Workshop", () => {
  it("builds a gift end to end and hands over the checked deploy", async () => {
    const { ws, store, fetched } = rig();
    const updates: PublicGift[] = [];
    const { gift, giverToken } = await ws.create(answers, spec, { visitor: "v1", showInWindow: true });
    expect(giverToken.length).toBeGreaterThan(10);
    expect(gift.builds[0].state).toBe("queued");
    expect(gift.queuePosition).toBe(0);
    ws.subscribe(gift.id, (g) => updates.push(g));

    await ws.kick();

    const done = (await ws.get(gift.id))!;
    expect(done.builds[0].state).toBe("ready");
    expect(done.liveUrl).toMatch(/^https:\/\/gift\.test\//);
    expect(done.spec.title).toBe("Where Are My Glasses");
    expect(done.builds[0].steps.length).toBeGreaterThan(3);
    expect(done.builds[0].credits).toBe(12.5);
    expect(fetched.some((u) => u.endsWith("gift.json"))).toBe(true);
    const states = new Set(updates.map((u) => u.builds[0].state));
    expect(states.has("building")).toBe(true);
    expect(states.has("ready")).toBe(true);
    expect(await store.getActive()).toBeNull();
    expect((await ws.status()).spent).toBe(12.5);
  });

  it("runs one build at a time and reports queue positions", async () => {
    const { ws } = rig();
    const a = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    const b = await ws.create({ ...answers, recipient: "Dad" }, spec, { visitor: "v2", showInWindow: false });
    expect(a.gift.queuePosition).toBe(0);
    expect(b.gift.queuePosition).toBe(1);
    await ws.kick();
    expect((await ws.get(a.gift.id))!.builds[0].state).toBe("ready");
    expect((await ws.get(b.gift.id))!.builds[0].state).toBe("ready");
    expect((await ws.get(a.gift.id))!.builds[0].doneAt!).toBeLessThanOrEqual((await ws.get(b.gift.id))!.builds[0].startedAt!);
  });

  it("limits each visitor to one gift a day", async () => {
    const { ws } = rig();
    await ws.create(answers, spec, { visitor: "same", showInWindow: false });
    await expect(ws.create(answers, spec, { visitor: "same", showInWindow: false })).rejects.toMatchObject({ reason: "daily" });
  });

  it("closes intake before the monthly cap, counting queued builds", async () => {
    const { ws } = rig({ monthlyCap: 50, estimatePerBuild: 20 });
    await ws.create(answers, spec, { visitor: "a", showInWindow: false });
    await ws.create(answers, spec, { visitor: "b", showInWindow: false });
    const s = await ws.status();
    expect(s.open).toBe(false);
    expect(s.reason).toBe("budget");
    await expect(ws.create(answers, spec, { visitor: "c", showInWindow: false })).rejects.toBeInstanceOf(IntakeClosed);
  });

  it("applies an alteration as a follow-up session and moves the live link", async () => {
    const { ws } = rig();
    const { gift, recipientKey } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const first = (await ws.get(gift.id))!.liveUrl;
    await expect(ws.alter(gift.id, "make the text bigger", "not-the-key")).rejects.toMatchObject({ reason: "unauthorized" });
    const altered = await ws.alter(gift.id, "make the text bigger", recipientKey);
    expect(altered!.alterationsLeft).toBe(1);
    await ws.kick();
    const after = (await ws.get(gift.id))!;
    expect(after.builds[1].kind).toBe("alteration");
    expect(after.builds[1].state).toBe("ready");
    expect(after.liveUrl).not.toBe(first);
  });

  it("refuses alterations before the gift is ready and after they run out", async () => {
    const { ws } = rig();
    const { gift, recipientKey: k } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await expect(ws.alter(gift.id, "bigger", k)).rejects.toMatchObject({ reason: "not-ready" });
    await ws.kick();
    await ws.alter(gift.id, "one", k);
    await ws.kick();
    await ws.alter(gift.id, "two", k);
    await ws.kick();
    await expect(ws.alter(gift.id, "three", k)).rejects.toMatchObject({ reason: "alterations" });
  });

  it("does not hand over a gift whose page fails the check", async () => {
    const { ws } = rig({ fetchText: async () => ({ status: 404, text: "not found" }) });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const g = (await ws.get(gift.id))!;
    expect(g.builds[0].state).toBe("failed");
    expect(g.liveUrl).toBeUndefined();
  });

  it("marks a failed agent run as failed and gives the alteration back", async () => {
    const { ws } = rig();
    const { gift, recipientKey } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    await ws.alter(gift.id, "FAILME please", recipientKey);
    await ws.kick();
    const g = (await ws.get(gift.id))!;
    expect(g.builds[1].state).toBe("failed");
    expect(g.alterationsLeft).toBe(2);
    expect(g.liveUrl).toBe(g.builds[0].deployUrl);
  });

  it("holds back a gift whose code reaches for another site", async () => {
    const { ws } = rig({
      fetchText: async (url) =>
        url.endsWith("app/app.js")
          ? { status: 200, text: 'const svg = "http://www.w3.org/2000/svg"; fetch("https://collect.example.com/x")' }
          : { status: 200, text: '<meta name="onesie-gift" content="1">', csp: CSP },
    });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const g = (await ws.get(gift.id))!;
    expect(g.builds[0].state).toBe("failed");
    expect(g.builds[0].error).toMatch(/outside itself/);
  });

  it("accepts inline SVG namespaces in the scan", async () => {
    const { ws } = rig({
      fetchText: async (url) =>
        url.endsWith("app/app.js")
          ? { status: 200, text: 'document.createElementNS("http://www.w3.org/2000/svg", "svg")' }
          : { status: 200, text: '<meta name="onesie-gift" content="1">', csp: CSP },
    });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    expect((await ws.get(gift.id))!.builds[0].state).toBe("ready");
  });

  it("frees the bench when the agent run no longer exists", async () => {
    const { ws, runner } = rig();
    const a = await ws.create(answers, spec, { visitor: "a", showInWindow: false });
    const b = await ws.create(answers, spec, { visitor: "b", showInWindow: false });
    const real = runner.snapshot.bind(runner);
    runner.snapshot = async (id: string) => {
      if (id === "run_1") throw Object.assign(new Error("gone"), { status: 404 });
      return real(id);
    };
    await ws.kick();
    expect((await ws.get(a.gift.id))!.builds[0].state).toBe("failed");
    expect((await ws.get(b.gift.id))!.builds[0].state).toBe("ready");
  });

  it("hands over the published copy, not the agent's preview", async () => {
    const seen: string[] = [];
    const { ws } = rig({
      publisher: { publish: async (_run: string, src: string) => ({ url: `${src}wrapped/`, deployId: "d1" }) },
      fetchText: async (url: string) => {
        seen.push(url);
        if (url.endsWith("gift.json")) return { status: 200, text: '{"title":"Clue Pal"}' };
        if (url.endsWith("app.js")) return { status: 200, text: "export {}" };
        return { status: 200, text: '<meta name="onesie-gift" content="1">', csp: CSP };
      },
    });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const g = (await ws.get(gift.id))!;
    expect(g.liveUrl).toMatch(/wrapped\/$/);
    expect(seen.every((u) => u.includes("/wrapped/"))).toBe(true);
  });

  it("fails closed when publishing fails", async () => {
    const { ws } = rig({ publisher: { publish: async () => { throw new Error("nope"); } } });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const g = (await ws.get(gift.id))!;
    expect(g.builds[0].state).toBe("failed");
    expect(g.liveUrl).toBeUndefined();
  });

  it("waits in line when the plan's single bench is busy instead of failing", async () => {
    const { ws, runner } = rig();
    let busy = 2;
    const real = runner.start.bind(runner);
    runner.start = async (p: string) => {
      if (busy-- > 0) throw Object.assign(new Error("concurrency_limit_reached"), { status: 429 });
      return real(p);
    };
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    expect((await ws.get(gift.id))!.builds[0].state).toBe("ready");
  });

  it("fails cleanly when the plan is out of credits", async () => {
    const { ws, runner } = rig();
    runner.start = async () => {
      throw Object.assign(new Error("ai_credit_limit_reached"), { status: 429 });
    };
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    await ws.kick();
    const b = (await ws.get(gift.id))!.builds[0];
    expect(b.state).toBe("failed");
    expect(b.error).toMatch(/out of making time/);
  });

  it("does not free the bench while another instance is still starting the run", async () => {
    let checked = false;
    const ctx: { ws?: Workshop; store?: MemoryStore; runner?: ScriptedRunner; first?: string; second?: string; advance?: (ms: number) => void } = {};
    const { ws, store, runner, advance } = rig({
      sleep: async (ms: number) => {
        ctx.advance!(ms);
        if (checked) return;
        checked = true;
        // The bench is still held, and the next gift is still waiting its turn.
        expect((await ctx.store!.getActive())?.giftId).toBe(ctx.first);
        expect((await ctx.ws!.get(ctx.second!))!.builds[0].state).toBe("queued");
        // The other instance finishes starting the run.
        const { runId } = await ctx.runner!.start("x");
        const g = (await ctx.store!.getGift(ctx.first!))!;
        g.runId = runId;
        await ctx.store!.putGift(g);
        await ctx.store!.updateActive({ ...(await ctx.store!.getActive())!, runId });
      },
    });
    Object.assign(ctx, { ws, store, runner, advance });
    const { gift } = await ws.create(answers, spec, { visitor: "v1", showInWindow: false });
    const job = (await store.queued())[0];
    await store.dequeue(job.key);
    await store.claimActive({ giftId: gift.id, buildId: job.buildId, startedAt: Date.UTC(2026, 11, 6, 12) });
    const second = await ws.create({ ...answers, recipient: "Dad" }, spec, { visitor: "v2", showInWindow: false });
    ctx.first = gift.id;
    ctx.second = second.gift.id;
    await ws.kick();
    expect(checked).toBe(true);
  });

  it("only lists gifts in the window when the giver opted in and they're ready", async () => {
    const { ws } = rig();
    const a = await ws.create(answers, spec, { visitor: "a", showInWindow: true });
    await ws.create(answers, spec, { visitor: "b", showInWindow: false });
    expect(await ws.window()).toHaveLength(0);
    await ws.kick();
    const list = await ws.window();
    expect(list.map((g) => g.id)).toEqual([a.gift.id]);
  });

  it("lets only the giver hide a gift from the window", async () => {
    const { ws } = rig();
    const { gift, giverToken } = await ws.create(answers, spec, { visitor: "a", showInWindow: true });
    expect(await ws.setShowInWindow(gift.id, "wrong", false)).toBe(false);
    expect(await ws.setShowInWindow(gift.id, giverToken, false)).toBe(true);
  });
});
