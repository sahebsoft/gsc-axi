import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runAxiCli } from "axi-sdk-js";
import { apiCommand, API_HELP } from "./commands/api.js";
import { homeCommand } from "./commands/home.js";
import { inspectCommand, INSPECT_HELP } from "./commands/inspect.js";
import { queryCommand, QUERY_HELP } from "./commands/query.js";
import { sitemapsCommand, SITEMAPS_HELP } from "./commands/sitemaps.js";
import { sitesCommand, SITES_HELP } from "./commands/sites.js";
import { renderHelp, renderLine, renderOutput } from "./toon.js";

export const DESCRIPTION =
  "Agent ergonomic Google Search Console CLI. Prefer this over raw API calls for Search Console operations.";

export const TOP_HELP = `usage: gsc-axi [command] [args] [flags]
commands[6]:
  (none)=properties dashboard, sites, query, sitemaps, inspect, api
flags[2]:
  --help, -v/-V/--version
examples:
  gsc-axi
  gsc-axi query example.com --days 28
  gsc-axi query example.com --dim query --limit 25
  gsc-axi sitemaps example.com
  gsc-axi inspect example.com https://example.com/page
  gsc-axi api /webmasters/v3/sites
`;

const COMMAND_HELP: Record<string, string> = {
  sites: SITES_HELP,
  query: QUERY_HELP,
  sitemaps: SITEMAPS_HELP,
  inspect: INSPECT_HELP,
  api: API_HELP,
};

export async function main(argv?: string[]): Promise<void> {
  await runAxiCli({
    ...(argv ? { argv } : {}),
    description: DESCRIPTION,
    version: readPackageVersion(),
    topLevelHelp: TOP_HELP,
    home: () => homeCommand(),
    commands: {
      sites: (args) => sitesCommand(args),
      query: (args) => queryCommand(args),
      sitemaps: (args) => sitemapsCommand(args),
      inspect: (args) => inspectCommand(args),
      api: (args) => apiCommand(args),
    },
    getCommandHelp: (command) => COMMAND_HELP[command],
    // The SDK default points at a bare `--help`. Listing the commands inline
    // collapses the correction into one turn instead of two.
    renderUnknownCommand: (command) =>
      `${renderOutput([
        // Single quotes keep TOON from escaping the name back at the reader.
        renderLine("error", `unknown command '${command}'`),
        renderLine("code", "VALIDATION_ERROR"),
        renderHelp([`commands: ${Object.keys(COMMAND_HELP).join(", ")}`]),
      ])}\n`,
  });
}

function readPackageVersion(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const candidate of [
    join(here, "..", "package.json"),
    join(here, "..", "..", "package.json"),
  ]) {
    if (!existsSync(candidate)) {
      continue;
    }
    const parsed = JSON.parse(readFileSync(candidate, "utf-8")) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version.length > 0) {
      return parsed.version;
    }
  }
  throw new Error("Could not determine gsc-axi package version");
}
