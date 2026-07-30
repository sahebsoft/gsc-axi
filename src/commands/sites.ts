import { parseArgs } from "../args.js";
import { listSites } from "../site.js";
import { renderHelp, renderLine, renderList, renderOutput } from "../toon.js";

export const SITES_HELP = `usage: gsc-axi sites
lists every Search Console property this Google account can read, with its permission level
flags[1]:
  --help
examples:
  gsc-axi sites
`;

export async function sitesCommand(argv: string[]): Promise<string> {
  const parsed = parseArgs(argv, {}, "sites");
  if (parsed.help) {
    return SITES_HELP;
  }

  const entries = await listSites();
  if (entries.length === 0) {
    return renderOutput([
      "sites: 0 properties found for this Google account",
      renderHelp([
        "Verify a property at https://search.google.com/search-console",
        "Or re-authenticate as a different account with `gws auth login`",
      ]),
    ]);
  }

  const rows = entries
    .map((entry) => ({ site: entry.siteUrl, permission: entry.permissionLevel }))
    .sort((a, b) => a.site.localeCompare(b.site));

  const unverified = rows.filter((row) => row.permission === "siteUnverifiedUser");
  const help = [
    "Run `gsc-axi query <site> --days 28` for clicks, impressions, CTR, position",
    "Run `gsc-axi query <site> --dim query --limit 25` for top search queries",
    "Run `gsc-axi sitemaps <site>` to see submitted sitemaps",
  ];
  if (unverified.length > 0) {
    // Verification is a property-level permission, not an OAuth scope, so no
    // re-auth will fix these. Say so before the agent tries.
    help.push(
      `${unverified.length} propert${unverified.length === 1 ? "y is" : "ies are"} unverified and will return 403 until verified in the Search Console UI`,
    );
  }

  return renderOutput([
    renderLine("count", `${rows.length} properties`),
    renderList("sites", rows),
    renderHelp(help),
  ]);
}
