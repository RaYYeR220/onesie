import { getContext, type Config } from "@netlify/server";
import { createApp, visitorHasher } from "../../server/app.js";
import { NetlifyRunner, ScriptedRunner, type Runner } from "../../server/runner.js";
import { FixedDrafter, GatewayDrafter, type Drafter } from "../../server/spec.js";
import { BlobsStore } from "../../server/store.js";
import { Workshop } from "../../server/workshop.js";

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
    return new Workshop({
      store: await BlobsStore.open(),
      runner,
      monthlyCap: Number(env("MONTHLY_CREDIT_CAP", "150")),
      estimatePerBuild: Number(env("EST_BUILD_CREDITS", "20")),
      maxQueue: Number(env("MAX_QUEUE", "8")),
    });
  })();
  return workshop;
}

let drafter: Drafter | null = null;
async function getDrafter() {
  drafter ??= env("DRAFTER") === "fixed" ? new FixedDrafter() : new GatewayDrafter();
  return drafter;
}

const hashVisitor = visitorHasher(env("VISITOR_SALT", "onesie"));

export default createApp({
  workshop: getWorkshop,
  drafter: getDrafter,
  secret: env("DRAFT_SECRET", "local-dev-secret-change-me"),
  visitor: () => hashVisitor(getContext().ip),
  background: (p) => getContext().waitUntil(p),
});

export const config: Config = {
  path: "/api/*",
  region: "fra",
};
