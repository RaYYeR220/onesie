import { describe, expect, it } from "vitest";
import { changedPaths, giftFiles, HEADERS_FILE, isWorkshopPreview, TEMPLATE_FILES } from "../server/publisher.ts";
import { GIFT_POLICY } from "../server/policy.ts";

const diff = `diff --git a/app/app.css b/app/app.css
index efce4d2..4f4ea9f 100755
--- a/app/app.css
+++ b/app/app.css
@@ -1 +1,2 @@
-/* x */
+main { }
diff --git a/app/words.js b/app/words.js
new file mode 100644
--- /dev/null
+++ b/app/words.js
@@ -0,0 +1 @@
+export const WORDS = [];
diff --git a/old.txt b/old.txt
deleted file mode 100644
--- a/old.txt
+++ /dev/null
@@ -1 +0,0 @@
-gone
diff --git a/netlify.toml b/netlify.toml
--- a/netlify.toml
+++ b/netlify.toml
@@ -1 +1 @@
-a
+b
`;

describe("publishing a gift", () => {
  it("reads added and modified paths and skips deleted ones", () => {
    expect(changedPaths(diff)).toEqual(["app/app.css", "app/words.js", "netlify.toml"]);
  });

  it("publishes the template plus new files, never config or odd paths", () => {
    const files = giftFiles([...changedPaths(diff), "../etc/passwd", ".env", "_headers", "shell/x.php", "a b.js"]);
    for (const t of TEMPLATE_FILES) expect(files).toContain(t);
    expect(files).toContain("app/words.js");
    expect(files).not.toContain("netlify.toml");
    expect(files).not.toContain("_headers");
    expect(files.some((f) => f.includes("..") || f.startsWith(".") || f.endsWith(".php") || f.includes(" "))).toBe(false);
  });

  it("attaches the exact gift policy to every published file", () => {
    expect(HEADERS_FILE.split("\n")[0]).toBe("/*");
    expect(HEADERS_FILE).toContain(`Content-Security-Policy: ${GIFT_POLICY}`);
  });

  it("only reads previews of the workshop project", () => {
    expect(isWorkshopPreview("https://agent-6b160bf1--onesie-workshop.netlify.app", "onesie-workshop")).toBe(true);
    expect(isWorkshopPreview("https://6b160cc3--onesie-workshop.netlify.app/", "onesie-workshop")).toBe(true);
    expect(isWorkshopPreview("http://agent-1--onesie-workshop.netlify.app", "onesie-workshop")).toBe(false);
    expect(isWorkshopPreview("https://onesie-workshop.netlify.app", "onesie-workshop")).toBe(false);
    expect(isWorkshopPreview("https://x--onesie-workshop.netlify.app.evil.com", "onesie-workshop")).toBe(false);
    expect(isWorkshopPreview("https://x--other-site.netlify.app", "onesie-workshop")).toBe(false);
    expect(isWorkshopPreview("https://169.254.169.254/latest", "onesie-workshop")).toBe(false);
  });
});
