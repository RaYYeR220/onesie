import { createHash } from "node:crypto";
import { NetlifyAPI } from "@netlify/api";
import { GIFT_POLICY } from "./policy.ts";

/**
 * Agent Runner previews are served with Netlify's own framing policy and none of the
 * workshop's headers. So the agent builds, and Onesie publishes: it reads the files the
 * run changed, takes them from the run's preview, and deploys them as a draft deploy of
 * the workshop project with the gift policy attached. Each gift gets its own origin.
 */
export interface Publisher {
  publish(runId: string, sourceUrl: string, label: string): Promise<{ url: string; deployId: string }>;
}

/** Every gift is the template plus whatever the agent changed. */
export const TEMPLATE_FILES = ["index.html", "gift.json", "app/app.js", "app/app.css", "shell/tokens.css", "shell/kit.css", "shell/shell.js"];
const SERVED = /\.(html|js|css|json|svg|txt)$/i;
const SKIP = new Set(["netlify.toml", "AGENTS.md", "CLAUDE.md", "_headers", "_redirects"]);
const MAX_FILES = 24;
const MAX_FILE_BYTES = 400_000;

export const HEADERS_FILE = `/*\n  Content-Security-Policy: ${GIFT_POLICY}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex\n`;

/** Paths a unified diff adds or modifies (deleted files are left out). */
export function changedPaths(diff: string): string[] {
  const out = new Set<string>();
  const blocks = diff.split(/^diff --git /m).slice(1);
  for (const block of blocks) {
    const m = /^a\/(\S+) b\/(\S+)/.exec(block);
    if (!m) continue;
    if (/^deleted file mode/m.test(block) || /^\+\+\+ \/dev\/null$/m.test(block)) continue;
    out.add(m[2]);
  }
  return [...out];
}

/** The files a published gift is made of: safe, served, relative paths only. */
export function giftFiles(changed: string[]): string[] {
  const all = new Set([...TEMPLATE_FILES, ...changed]);
  return [...all].filter((p) => !SKIP.has(p) && SERVED.test(p) && !p.startsWith(".") && !p.includes("..") && !p.includes("//") && /^[\w./-]+$/.test(p)).slice(0, MAX_FILES);
}

/** Only previews of the workshop project itself are ever read. */
export function isWorkshopPreview(url: string, siteName: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && new RegExp(`^[a-z0-9-]+--${siteName.replace(/[^a-z0-9-]/g, "")}\.netlify\.app$`).test(u.hostname);
  } catch {
    return false;
  }
}

/** Reads a response body, giving up as soon as it passes the limit. */
async function readCapped(r: Response, max: number): Promise<Buffer> {
  const declared = Number(r.headers.get("content-length") ?? "0");
  if (declared > max) throw new Error("too large");
  if (!r.body) return Buffer.alloc(0);
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export class NetlifyPublisher implements Publisher {
  private api: NetlifyAPI;
  private token: string;
  private siteId: string;
  private siteName: string;

  constructor(token: string, siteId: string, siteName: string) {
    this.token = token;
    this.siteId = siteId;
    this.siteName = siteName;
    this.api = new NetlifyAPI(token, { userAgent: "onesie/0.1" });
  }

  async publish(runId: string, sourceUrl: string, label: string) {
    if (!isWorkshopPreview(sourceUrl, this.siteName)) throw new Error("unexpected preview host");
    const diffRes = await fetch(`https://api.netlify.com/api/v1/agent_runners/${encodeURIComponent(runId)}/diff`, {
      headers: { authorization: `Bearer ${this.token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!diffRes.ok) throw new Error(`diff ${diffRes.status}`);
    const paths = giftFiles(changedPaths(await diffRes.text()));

    const base = sourceUrl.endsWith("/") ? sourceUrl : `${sourceUrl}/`;
    const files: Record<string, Buffer> = {};
    for (const p of paths) {
      const r = await fetch(new URL(p, base), { redirect: "error", signal: AbortSignal.timeout(10_000) });
      if (r.status !== 200) {
        if (TEMPLATE_FILES.includes(p)) throw new Error(`missing ${p}`);
        continue;
      }
      files[`/${p}`] = await readCapped(r, MAX_FILE_BYTES);
    }
    files["/_headers"] = Buffer.from(HEADERS_FILE);

    const digests = Object.fromEntries(Object.entries(files).map(([p, b]) => [p, createHash("sha1").update(b).digest("hex")]));
    const deploy: any = await this.api.createSiteDeploy({
      site_id: this.siteId,
      title: label.slice(0, 80),
      body: { files: digests, draft: true } as any,
    } as any);
    const bySha = new Map(Object.entries(digests).map(([p, s]) => [s, p]));
    for (const sha of deploy.required ?? []) {
      const p = bySha.get(sha);
      if (p) await this.api.uploadDeployFile({ deploy_id: deploy.id, path: p.slice(1), body: files[p] } as any);
    }
    for (let i = 0; i < 40; i++) {
      const d: any = await this.api.getDeploy({ deploy_id: deploy.id });
      if (d.state === "ready") return { url: String(d.deploy_ssl_url ?? d.deploy_url), deployId: String(deploy.id) };
      if (d.state === "error") throw new Error("deploy failed");
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error("deploy timed out");
  }
}

/** For tests and local development: the "published" copy is the preview itself. */
export class PassThroughPublisher implements Publisher {
  async publish(_runId: string, sourceUrl: string) {
    return { url: sourceUrl, deployId: "local" };
  }
}
