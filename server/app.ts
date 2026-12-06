import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { Drafter } from "./spec.ts";
import type { Answers, Spec } from "./types.ts";
import { dayOf, hash, IntakeClosed, type Workshop } from "./workshop.ts";

export interface AppDeps {
  workshop: () => Promise<Workshop>;
  drafter: () => Promise<Drafter>;
  secret: string;
  /** Who is asking: a salted hash of the caller's IP, never the IP itself. */
  visitor: (req: Request) => string;
  background: (p: Promise<unknown>) => void;
  maxStreams?: number;
  draftsPerVisitorPerDay?: number;
}

const short = (max: number) => z.string().trim().min(1).max(max);
const AnswersSchema = z.object({
  recipient: short(40),
  relationship: short(40),
  loves: short(280),
  snag: short(280),
  inJoke: z.string().trim().max(280).optional(),
  tech: z.enum(["barely", "gets-by", "tinkerer"]),
  giver: short(40),
  note: z.string().trim().max(400).optional(),
});
const SpecShape = z.object({
  title: short(48),
  purpose: short(220),
  features: z.array(short(160)).min(2).max(4),
  examples: z.array(short(160)).min(2).max(4),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

const CLOSED_COPY: Record<IntakeClosed["reason"], string> = {
  budget: "The workshop has used this month's making time. Gifts already made still open, and you can unwrap the ones in the window.",
  queue: "The workshop's queue is full right now. Try again in a few minutes.",
  daily: "One gift per person per day, so there's making time for everyone. Come back tomorrow.",
  alterations: "This gift has used both of its changes.",
  busy: "A change is already being made to this gift.",
  "not-ready": "This gift isn't finished yet.",
  unauthorized: "Only the person this gift was made for can ask for changes.",
};

export function createApp(deps: AppDeps) {
  const app = new Hono().basePath("/api");
  let streams = 0;
  const drafts = new Map<string, number>();

  const sign = (answers: Answers, spec: Spec) =>
    createHmac("sha256", deps.secret).update(JSON.stringify([answers, spec])).digest("base64url");

  app.onError((err, c) => {
    if (err instanceof IntakeClosed) {
      return c.json({ error: err.reason, message: CLOSED_COPY[err.reason] }, err.reason === "unauthorized" ? 403 : 409);
    }
    console.error(err);
    return c.json({ error: "internal", message: "Something went wrong in the workshop." }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  app.get("/status", async (c) => {
    const ws = await deps.workshop();
    deps.background(ws.kick());
    return c.json(await ws.status());
  });

  app.post("/drafts", async (c) => {
    const parsed = AnswersSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid", message: "A few answers are missing." }, 400);
    const who = `${dayOf(Date.now())}:${deps.visitor(c.req.raw)}`;
    const used = drafts.get(who) ?? 0;
    if (used >= (deps.draftsPerVisitorPerDay ?? 8)) {
      return c.json({ error: "drafts", message: "That's a lot of ideas for one day. Pick one of your drafts or come back tomorrow." }, 429);
    }
    drafts.set(who, used + 1);
    if (drafts.size > 5000) drafts.clear();
    const answers = parsed.data as Answers;
    const result = await (await deps.drafter()).draft(answers);
    if (!result.ok) return c.json({ ok: false, message: result.reason });
    return c.json({ ok: true, spec: result.spec, signature: sign(answers, result.spec) });
  });

  app.post("/gifts", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({ answers: AnswersSchema, spec: SpecShape, signature: z.string().min(10), showInWindow: z.boolean().default(false) })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: "invalid", message: "That gift is missing something." }, 400);
    const { answers, spec, signature, showInWindow } = parsed.data;
    const expected = Buffer.from(sign(answers as Answers, spec));
    const got = Buffer.from(signature);
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
      return c.json({ error: "unsigned", message: "Please draft the gift again before sending it to the workshop." }, 400);
    }
    const ws = await deps.workshop();
    const created = await ws.create(answers as Answers, spec, { visitor: deps.visitor(c.req.raw), showInWindow });
    deps.background(ws.kick());
    return c.json(created, 201);
  });

  app.get("/gifts/:id", async (c) => {
    const ws = await deps.workshop();
    const g = await ws.get(c.req.param("id"));
    deps.background(ws.kick());
    return g ? c.json(g) : c.json({ error: "not-found", message: "There's no gift here." }, 404);
  });

  app.get("/gifts/:id/events", async (c) => {
    const ws = await deps.workshop();
    const id = c.req.param("id");
    const first = await ws.get(id);
    if (!first) return c.json({ error: "not-found" }, 404);
    if (streams >= (deps.maxStreams ?? 20)) return c.json({ error: "busy", message: "poll" }, 503);
    deps.background(ws.kick());
    streams += 1;
    return streamSSE(c, async (stream) => {
      let closed = false;
      const send = (g: unknown) => {
        if (!closed) void stream.writeSSE({ event: "gift", data: JSON.stringify(g) });
      };
      const off = ws.subscribe(id, send);
      stream.onAbort(() => {
        closed = true;
      });
      try {
        send(first);
        while (!closed) {
          await stream.sleep(15_000);
          if (!closed) await stream.writeSSE({ event: "ping", data: String(Date.now()) });
        }
      } finally {
        off();
        streams -= 1;
      }
    });
  });

  app.post("/gifts/:id/alterations", async (c) => {
    const parsed = z
      .object({ request: z.string().trim().min(3).max(400), key: z.string().min(8).max(64) })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid", message: "Say what you'd like changed in a few words." }, 400);
    if (/https?:\/\/|www\./i.test(parsed.data.request)) {
      return c.json({ error: "invalid", message: "Gifts can't link to other sites. Describe the change in words instead." }, 400);
    }
    const who = `alter:${dayOf(Date.now())}:${deps.visitor(c.req.raw)}`;
    const tries = drafts.get(who) ?? 0;
    if (tries >= 6) return c.json({ error: "drafts", message: "That's a lot of changes for one day. Come back tomorrow." }, 429);
    drafts.set(who, tries + 1);
    const ws = await deps.workshop();
    if (!(await ws.canAlter(c.req.param("id"), parsed.data.key))) return c.json({ error: "not-found" }, 404);
    const verdict = await (await deps.drafter()).screen(parsed.data.request);
    if (!verdict.ok) return c.json({ error: "refused", message: verdict.reason }, 422);
    const g = await ws.alter(c.req.param("id"), parsed.data.request, parsed.data.key);
    if (!g) return c.json({ error: "not-found" }, 404);
    deps.background(ws.kick());
    return c.json(g, 202);
  });

  app.patch("/gifts/:id/window", async (c) => {
    const parsed = z.object({ token: z.string().min(10), show: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const ok = await (await deps.workshop()).setShowInWindow(c.req.param("id"), parsed.data.token, parsed.data.show);
    return ok ? c.json({ ok: true }) : c.json({ error: "forbidden" }, 403);
  });

  app.get("/window", async (c) => {
    const ws = await deps.workshop();
    c.header("Cache-Control", "public, max-age=30");
    return c.json(await ws.window());
  });

  return app;
}

export function visitorHasher(salt: string) {
  return (ip: string | undefined) => hash(`${salt}:${dayOf(Date.now())}:${ip ?? "unknown"}`).slice(0, 22);
}
