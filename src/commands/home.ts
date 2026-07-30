import { listSites } from "../site.js";
import { renderHelp, renderLine, renderList, renderOutput } from "../toon.js";

/**
 * No-args view. Shows live properties rather than a usage manual so the agent
 * can act on the first call instead of spending a turn on `--help`.
 *
 * The SDK prepends the `bin:` and `description:` header, so this renders only
 * the live state below it.
 */
export async function homeCommand(): Promise<string> {
  const entries = await listSites();

  if (entries.length === 0) {
    return renderOutput([
      "sites: 0 properties found for this Google account",
      renderHelp([
        "Verify a property at https://search.google.com/search-console",
        "Or re-authenticate with `gws auth login`",
      ]),
    ]);
  }

  const rows = entries
    .map((entry) => ({ site: entry.siteUrl, permission: entry.permissionLevel }))
    .sort((a, b) => a.site.localeCompare(b.site));

  return renderOutput([
    renderLine("count", `${rows.length} properties`),
    renderList("sites", rows),
    renderHelp([
      "Run `gsc-axi query <site> --days 28` for clicks, impressions, CTR, position",
      "Run `gsc-axi query <site> --dim query --limit 25` for top search queries",
      "Run `gsc-axi sitemaps <site>` or `gsc-axi inspect <site> <url>`",
      "Run `gsc-axi <command> --help` for flags; commands: sites, query, sitemaps, inspect, api",
    ]),
  ]);
}
