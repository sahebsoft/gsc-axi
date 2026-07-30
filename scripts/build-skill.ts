import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSkillMarkdown } from "../src/skill.js";

/**
 * Generate skills/gsc-axi/SKILL.md from the CLI's own description and help, so
 * the shipped skill can never drift from what the tool actually does.
 *
 * Pass --check to verify the committed file is current instead of rewriting it.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "skills", "gsc-axi", "SKILL.md");
const rendered = createSkillMarkdown();

if (process.argv.includes("--check")) {
  const current = readFileSync(target, "utf-8").toString();
  if (current !== rendered) {
    console.error("SKILL.md is stale. Run `npm run build:skill` and commit the result.");
    process.exit(1);
  }
  console.log("SKILL.md is up to date.");
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, rendered);
  console.log(`Wrote ${target}`);
}
