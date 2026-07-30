import { boolFlag, parseArgs } from "../args.js";
import { call, NOT_FOUND, encodeSite, sitemapPath } from "../api.js";
import { validationError } from "../errors.js";
import { resolveSite } from "../site.js";
import { renderHelp, renderLine, renderList, renderOutput } from "../toon.js";

export const SITEMAPS_HELP = `usage: gsc-axi sitemaps <site>
       gsc-axi sitemaps submit <site> <sitemap-url>
       gsc-axi sitemaps delete <site> <sitemap-url> --yes
flags[2]:
  --yes (delete only, required; deleting is not reversible from here), --help
examples:
  gsc-axi sitemaps example.com
  gsc-axi sitemaps submit example.com https://example.com/sitemap.xml
  gsc-axi sitemaps delete example.com https://example.com/old.xml --yes
`;

interface SitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  isSitemapsIndex?: boolean;
  errors?: string;
  warnings?: string;
  contents?: { submitted?: string; indexed?: string }[];
}

const DAY_MS = 86_400_000;
/** Google refetching a sitemap less often than this is worth surfacing. */
const STALE_FETCH_DAYS = 30;

export async function sitemapsCommand(argv: string[]): Promise<string> {
  if (argv[0] === "submit") {
    return submitSitemap(argv.slice(1));
  }
  if (argv[0] === "delete") {
    return deleteSitemap(argv.slice(1));
  }

  const parsed = parseArgs(argv, {}, "sitemaps");
  if (parsed.help) {
    return SITEMAPS_HELP;
  }
  if (parsed.positional.length === 0) {
    throw validationError("sitemaps needs a site", ["gsc-axi sitemaps <site>"]);
  }

  const site = await resolveSite(parsed.positional[0]);
  const data = await call<{ sitemap?: SitemapEntry[] }>(
    `/webmasters/v3/sites/${encodeSite(site)}/sitemaps`,
  );
  const entries = data.sitemap ?? [];

  if (entries.length === 0) {
    return renderOutput([
      renderLine("site", site),
      "sitemaps: 0 sitemaps submitted for this property",
      renderHelp([
        `Submit one with \`gsc-axi sitemaps submit ${parsed.positional[0]} <sitemap-url>\``,
      ]),
    ]);
  }

  const rows = entries.map((entry) => ({
    path: entry.path,
    lastSubmitted: day(entry.lastSubmitted),
    // lastDownloaded is when Google actually refetched the file, which is the
    // field that reveals an abandoned sitemap. lastSubmitted only records when
    // it was first registered and can be years stale while all is well.
    lastDownloaded: day(entry.lastDownloaded),
    submitted: sum(entry, "submitted"),
    errors: Number(entry.errors ?? 0),
    warnings: Number(entry.warnings ?? 0),
    pending: entry.isPending === true,
    index: entry.isSitemapsIndex === true,
  }));

  const help: string[] = [];
  const stale = rows.filter((row) => olderThanDays(row.lastDownloaded, STALE_FETCH_DAYS));
  if (stale.length > 0) {
    help.push(
      `${stale.length} sitemap(s) not refetched by Google in over ${STALE_FETCH_DAYS} days; resubmit with \`gsc-axi sitemaps submit ${parsed.positional[0]} <sitemap-url>\``,
    );
  }
  if (rows.some((row) => row.errors > 0 || row.warnings > 0)) {
    // The API exposes only counts, never the per-issue detail, so point at the
    // UI rather than implying gsc-axi can enumerate them.
    help.push("Error and warning detail is UI-only; the API returns counts alone");
  }

  return renderOutput([
    renderLine("site", site),
    renderLine("count", `${rows.length} sitemaps`),
    renderList("sitemaps", rows),
    renderHelp(help),
  ]);
}

async function submitSitemap(argv: string[]): Promise<string> {
  const parsed = parseArgs(argv, {}, "sitemaps submit");
  if (parsed.help) {
    return SITEMAPS_HELP;
  }
  if (parsed.positional.length < 2) {
    throw validationError("submit needs a site and a sitemap URL", [
      "gsc-axi sitemaps submit example.com https://example.com/sitemap.xml",
    ]);
  }

  const [siteArg, sitemap] = parsed.positional;
  // Validate before any network call so a typo costs no round trip.
  if (!/^https?:\/\//.test(sitemap)) {
    throw validationError(`sitemap must be a full URL, got "${sitemap}"`, [
      `Example: gsc-axi sitemaps submit ${siteArg} https://example.com/sitemap.xml`,
    ]);
  }

  const site = await resolveSite(siteArg);
  await call(sitemapPath(site, sitemap), { method: "PUT" });

  return renderOutput([
    renderLine("submitted", sitemap),
    renderLine("site", site),
    renderHelp([
      `Google processes it asynchronously; run \`gsc-axi sitemaps ${siteArg}\` shortly for status`,
    ]),
  ]);
}

async function deleteSitemap(argv: string[]): Promise<string> {
  const parsed = parseArgs(argv, { "--yes": "bool" }, "sitemaps delete");
  if (parsed.help) {
    return SITEMAPS_HELP;
  }
  if (parsed.positional.length < 2) {
    throw validationError("delete needs a site and a sitemap URL", [
      "gsc-axi sitemaps delete example.com https://example.com/old.xml --yes",
    ]);
  }
  if (!boolFlag(parsed, "--yes")) {
    throw validationError("delete needs --yes to confirm", [
      "Deleting is not reversible from here; re-run with --yes to proceed",
    ]);
  }

  const [siteArg, sitemap] = parsed.positional;
  const site = await resolveSite(siteArg);
  const result = await call(sitemapPath(site, sitemap), {
    method: "DELETE",
    allow404: true,
  });

  if (result === NOT_FOUND) {
    // Already absent is the desired end state, so this is a no-op, not a failure.
    return renderLine("deleted", `${sitemap} was not submitted for this property (no-op)`);
  }

  return renderOutput([
    renderLine("deleted", sitemap),
    renderLine("site", site),
    renderHelp([`Run \`gsc-axi sitemaps ${siteArg}\` to confirm the remaining sitemaps`]),
  ]);
}

function day(iso: string | undefined): string {
  return iso ? iso.slice(0, 10) : "never";
}

function sum(entry: SitemapEntry, key: "submitted" | "indexed"): number {
  return (entry.contents ?? []).reduce((total, item) => total + Number(item[key] ?? 0), 0);
}

function olderThanDays(isoDay: string, days: number): boolean {
  if (isoDay === "never") {
    return true;
  }
  const parsed = Date.parse(isoDay);
  return Number.isFinite(parsed) && Date.now() - parsed > days * DAY_MS;
}
