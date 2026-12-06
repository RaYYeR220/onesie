import { NetlifyAPI } from "@netlify/api";
import type { RunSnapshot, Step } from "./types.ts";

export interface RunnerConfig {
  siteId: string;
  baseDeployId?: string;
  agent: string;
  model?: string;
  effort?: "low" | "medium" | "high";
}

/** The slice of Netlify Agent Runners this app relies on. */
export interface Runner {
  start(prompt: string): Promise<{ runId: string }>;
  followUp(runId: string, prompt: string): Promise<{ sessionId: string }>;
  snapshot(runId: string): Promise<RunSnapshot>;
  answer(runId: string, sessionId: string, refId: string, questions: number): Promise<void>;
  stop(runId: string): Promise<void>;
}

type Json = Record<string, any>;

const ANSWER =
  "Make the simplest sensible choice yourself and keep going. Do not ask further questions.";

export class NetlifyRunner implements Runner {
  private api: NetlifyAPI;
  private cfg: RunnerConfig;

  constructor(token: string, cfg: RunnerConfig) {
    this.cfg = cfg;
    this.api = new NetlifyAPI(token, { userAgent: "onesie/0.1" });
  }

  async start(prompt: string) {
    const body: { prompt: string; agent?: string; model?: string; effort?: "low" | "medium" | "high"; deploy_id?: string } = {
      prompt,
      agent: this.cfg.agent,
    };
    if (this.cfg.model) body.model = this.cfg.model;
    if (this.cfg.effort) body.effort = this.cfg.effort;
    if (this.cfg.baseDeployId) body.deploy_id = this.cfg.baseDeployId;
    const run: Json = await this.api.createSiteAgentRunner({ site_id: this.cfg.siteId, body });
    return { runId: String(run.id) };
  }

  async followUp(runId: string, prompt: string) {
    const body: Json = { prompt, agent: this.cfg.agent };
    if (this.cfg.model) body.model = this.cfg.model;
    const session: Json = await this.api.createAgentRunnerSession({ agent_runner_id: runId, body });
    return { sessionId: String(session.id) };
  }

  async snapshot(runId: string): Promise<RunSnapshot> {
    const [run, sessions]: [Json, Json[]] = await Promise.all([
      this.api.getAgentRunner({ agent_runner_id: runId }),
      this.api.listAgentRunnerSessions({ agent_runner_id: runId, per_page: 20 }),
    ]);
    const latest = newest(sessions);
    return {
      state: String(run.state ?? "new"),
      currentTask: run.current_task || undefined,
      previewState: run.preview_state || undefined,
      latestDeployUrl: run.latest_session_deploy_url || undefined,
      session: latest && {
        id: String(latest.id),
        state: String(latest.state ?? "new"),
        steps: toSteps(latest.steps),
        deployUrl: latest.deploy_url || undefined,
        result: latest.result || undefined,
        credits: typeof latest.usage?.total_credits_cost === "number" ? latest.usage.total_credits_cost : undefined,
        pendingInteractions: pending(latest.interactions),
      },
    };
  }

  async answer(runId: string, sessionId: string, refId: string, questions: number) {
    await this.api.answerAgentRunnerSession({
      agent_runner_id: runId,
      agent_runner_session_id: sessionId,
      body: { refId, response: Array.from({ length: Math.max(questions, 1) }, () => ANSWER) },
    });
  }

  async stop(runId: string) {
    await this.api.stopAgentRunner({ agent_runner_id: runId });
  }
}

function newest(sessions: Json[] | undefined): Json | undefined {
  if (!Array.isArray(sessions) || sessions.length === 0) return undefined;
  return [...sessions].sort((a, b) => Date.parse(b.created_at ?? 0) - Date.parse(a.created_at ?? 0))[0];
}

function toSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s: Json) => ({ title: String(s?.title ?? "").trim(), message: s?.message ? String(s.message).trim() : undefined }))
    .filter((s) => s.title.length > 0);
}

function pending(raw: unknown): { refId: string; questions: number }[] {
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw as Json)
    .filter(([, v]) => v?.status === "pending")
    .map(([refId, v]) => ({
      refId,
      questions: v?.type === "question" && Array.isArray(v.payload) ? v.payload.length : 0,
    }));
}

/**
 * A scripted stand-in for local development and tests. Each run walks through
 * the same states the real API reports, a few seconds apart.
 */
export class ScriptedRunner implements Runner {
  private runs = new Map<string, { startedAt: number; sessions: { id: string; startedAt: number; prompt: string }[] }>();
  private n = 0;
  private opts: { stepMs?: number; deployBase?: string; failOn?: RegExp; now?: () => number };

  constructor(opts: { stepMs?: number; deployBase?: string; failOn?: RegExp; now?: () => number } = {}) {
    this.opts = opts;
  }

  private now() {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  async start(prompt: string) {
    const runId = `run_${++this.n}`;
    this.runs.set(runId, { startedAt: this.now(), sessions: [{ id: `${runId}_s1`, startedAt: this.now(), prompt }] });
    return { runId };
  }

  async followUp(runId: string, prompt: string) {
    const run = this.runs.get(runId);
    if (!run) throw new Error("unknown run");
    const id = `${runId}_s${run.sessions.length + 1}`;
    run.sessions.push({ id, startedAt: this.now(), prompt });
    return { sessionId: id };
  }

  async snapshot(runId: string): Promise<RunSnapshot> {
    const run = this.runs.get(runId);
    if (!run) throw Object.assign(new Error("unknown run"), { status: 404 });
    const s = run.sessions[run.sessions.length - 1];
    const stepMs = this.opts.stepMs ?? 2500;
    const script: Step[] = [
      { title: "Reading the workshop rules" },
      { title: "Planning the app", message: "One screen, big buttons, seeded examples" },
      { title: "Writing app/app.js" },
      { title: "Styling app/app.css" },
      { title: "Filling in gift.json" },
      { title: "Checking the page loads" },
    ];
    const elapsed = this.now() - s.startedAt;
    const shown = Math.min(script.length, Math.floor(elapsed / stepMs) + 1);
    const failed = this.opts.failOn?.test(s.prompt) ?? false;
    const finished = elapsed >= stepMs * (script.length + 1);
    const deployUrl = `${this.opts.deployBase ?? "https://example.invalid"}/${s.id}/`;
    const state = finished ? (failed ? "error" : "done") : "running";
    return {
      state,
      currentTask: finished ? undefined : script[shown - 1]?.title,
      previewState: finished && !failed ? "ready" : undefined,
      latestDeployUrl: finished && !failed ? deployUrl : undefined,
      session: {
        id: s.id,
        state,
        steps: script.slice(0, shown),
        deployUrl: finished && !failed ? deployUrl : undefined,
        result: finished && !failed ? "Built a small app for them." : undefined,
        credits: finished ? 12.5 : undefined,
        pendingInteractions: [],
      },
    };
  }

  async answer() {}

  async stop(runId: string) {
    this.runs.delete(runId);
  }
}
