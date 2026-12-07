import { getContext, type Config } from "@netlify/server";
import { createApp, visitorHasher } from "../../server/app.ts";
import { NetlifyPublisher, PassThroughPublisher, type Publisher } from "../../server/publisher.ts";
import { NetlifyRunner, ScriptedRunner, type Runner } from "../../server/runner.ts";
import { FixedDrafter, GatewayDrafter, type Drafter } from "../../server/spec.ts";
import { BlobsStore } from "../../server/store.ts";
import { Workshop } from "../../server/workshop.ts";

const env = (k: string, d = "") => process.env[k] ?? d;

let workshop: Promise<Workshop> | null = null;
function getWorkshop() {
  workshop ??= (async () => {
    const token = env("NETLIFY_AGENT_TOKEN");
    const scripted = env("RUNNER") === "scripted" || !token;
    const runner: Runner = scripted
      ? new ScriptedRunner({ deployBase: env("SCRIPTED_DEPLOY_BASE", "https://example.invalid") })
      : new NetlifyRunner(token, {
          siteId: env("WORKSHOP_SITE_ID"),
          baseDeployId: env("WORKSHOP_DEPLOY_ID") || undefined,
          agent: env("RUNNER_AGENT", "claude"),
          model: env("RUNNER_MODEL") || undefined,
          effort: (env("RUNNER_EFFORT", "low") as "low" | "medium" | "high") || undefined,
        });
    const publisher: Publisher = scripted ? new PassThroughPublisher() : new NetlifyPublisher(token, env("WORKSHOP_SITE_ID"), env("WORKSHOP_SITE_NAME", "onesie-workshop"));
    return new Workshop({
      store: await BlobsStore.open(),
      runner,
      publisher,
      monthlyCap: Number(env("MONTHLY_CREDIT_CAP", "150")),
      estimatePerBuild: Number(env("EST_BUILD_CREDITS", "20")),
      maxQueue: Number(env("MAX_QUEUE", "8")),
      dailyLimit: env("DAILY_LIMIT") !== "off",
    });
  })();
  return workshop;
}

let drafter: Drafter | null = null;
async function getDrafter() {
  drafter ??= env("DRAFTER") === "fixed" ? new FixedDrafter() : new GatewayDrafter();
  return drafter;
}

const localDev = env("NETLIFY_DEV") === "true";
const secret = env("DRAFT_SECRET");
if (!localDev && secret.length < 32) {
  throw new Error("DRAFT_SECRET must be set (32+ characters) outside local development.");
}

const hashVisitor = visitorHasher(env("VISITOR_SALT") || secret || "local");

export default createApp({
  workshop: getWorkshop,
  drafter: getDrafter,
  secret: secret || "local-development-only",
  visitor: () => hashVisitor(getContext().ip),
  background: (p) => getContext().waitUntil(p),
});

export const config: Config = {
  path: "/api/*",
  region: "fra",
};
