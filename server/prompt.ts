import type { Answers, Spec, TechComfort } from "./types.js";

const TECH_GUIDANCE: Record<TechComfort, string> = {
  barely:
    "They barely use technology: one screen, very large text and buttons, no settings, no hidden menus, nothing to configure, obvious labels in plain words.",
  "gets-by": "They are comfortable with everyday apps: keep it simple and friendly, one main screen plus at most one secondary view.",
  tinkerer: "They enjoy technology: it can have a little depth (filters, a small stats view), but it must still be quick to use.",
};

function clean(s: string | undefined, max = 280): string {
  return (s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function makePrompt(a: Answers, spec: Spec): string {
  const lines = [
    `Make a gift app for ${clean(a.recipient, 40)} (${clean(a.relationship, 40)}), from ${clean(a.giver, 40)}.`,
    "",
    `The app: "${clean(spec.title, 60)}". ${clean(spec.purpose, 200)}`,
    "It should:",
    ...spec.features.slice(0, 4).map((f) => `- ${clean(f, 160)}`),
    "",
    "Seed it with these example entries so it is never empty on first open:",
    ...spec.examples.slice(0, 4).map((e) => `- ${clean(e, 160)}`),
    "",
    `About ${clean(a.recipient, 40)}: loves ${clean(a.loves)}. A small thing that trips them up: ${clean(a.snag)}.`,
  ];
  const joke = clean(a.inJoke);
  if (joke) lines.push(`Something only the two of them would get (use it lightly, once): ${joke}.`);
  lines.push(
    TECH_GUIDANCE[a.tech] ?? TECH_GUIDANCE["gets-by"],
    `Accent colour: ${/^#[0-9a-f]{6}$/i.test(spec.accent) ? spec.accent : "#c2410c"}.`,
    "",
    "Follow AGENTS.md exactly. Do not ask questions; make sensible choices yourself.",
    "Work quickly: write app/app.js, app/app.css and gift.json, check them once, then stop.",
  );
  return lines.join("\n");
}

export function makeAlterationPrompt(recipient: string, request: string): string {
  return [
    `${clean(recipient, 40)}, who received this app as a gift, asks for a change:`,
    `"${clean(request, 400)}"`,
    "",
    "Apply exactly this change within the rules in AGENTS.md. Keep their saved data compatible (same storage keys) and leave everything else as it is.",
    "If the request is unsafe or outside the rules, make the closest kind and safe change instead.",
    "Do not ask questions. Work quickly, check once, then stop.",
  ].join("\n");
}
