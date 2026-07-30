import { parseArgs } from "../args.js";
import { call } from "../api.js";
import { validationError } from "../errors.js";
import { resolveSite } from "../site.js";
import { renderDetail, renderHelp, renderLine, renderList, renderOutput } from "../toon.js";

export const INSPECT_HELP = `usage: gsc-axi inspect <site> <url>
index status for a single URL: coverage, canonical, crawl, robots
flags[1]:
  --help
examples:
  gsc-axi inspect example.com https://example.com/some-page
`;

interface IndexStatus {
  verdict?: string;
  coverageState?: string;
  robotsTxtState?: string;
  indexingState?: string;
  googleCanonical?: string;
  userCanonical?: string;
  lastCrawlTime?: string;
  crawledAs?: string;
  referringUrls?: string[];
}

interface InspectionResult {
  inspectionResult?: {
    indexStatusResult?: IndexStatus;
    mobileUsabilityResult?: { verdict?: string };
    richResultsResult?: { verdict?: string };
    inspectionResultLink?: string;
  };
}

/** Google returns this when it no longer reports a signal at all. */
const UNREPORTED = "VERDICT_UNSPECIFIED";
const MAX_REFERRING = 10;

export async function inspectCommand(argv: string[]): Promise<string> {
  const parsed = parseArgs(argv, {}, "inspect");
  if (parsed.help) {
    return INSPECT_HELP;
  }
  if (parsed.positional.length < 2) {
    throw validationError("inspect needs a site and a URL", [
      "gsc-axi inspect example.com https://example.com/some-page",
    ]);
  }

  const [siteArg, url] = parsed.positional;
  const site = await resolveSite(siteArg);
  const data = await call<InspectionResult>("/v1/urlInspection/index:inspect", {
    method: "POST",
    body: { inspectionUrl: url, siteUrl: site },
  });

  const result = data.inspectionResult ?? {};
  const index = result.indexStatusResult ?? {};
  const blocks = [
    renderDetail("inspection", {
      url,
      verdict: index.verdict ?? "UNKNOWN",
      coverage: index.coverageState,
      indexed: index.indexingState,
      robots: index.robotsTxtState,
      canonical: index.googleCanonical,
      userCanonical: index.userCanonical,
      lastCrawl: index.lastCrawlTime?.slice(0, 10),
      crawledAs: index.crawledAs,
      // Suppressed when unreported so a retired signal does not read as real.
      richResults: unlessUnreported(result.richResultsResult?.verdict),
      mobileUsable: unlessUnreported(result.mobileUsabilityResult?.verdict),
    }),
  ];

  const help: string[] = [];
  if (
    index.googleCanonical &&
    index.userCanonical &&
    index.googleCanonical !== index.userCanonical
  ) {
    // Google overriding the page's own canonical is the single most common
    // cause of duplicate URLs competing for the same query, so call it out.
    help.push(
      "Google chose a different canonical than the page declares, which usually means duplicate URLs competing",
    );
  }

  const referring = index.referringUrls ?? [];
  if (referring.length > 0) {
    blocks.push(
      renderList(
        "referringUrls",
        referring.slice(0, MAX_REFERRING).map((value) => ({ url: value })),
      ),
    );
    if (referring.length > MAX_REFERRING) {
      help.push(`Showing ${MAX_REFERRING} of ${referring.length} referring URLs`);
    }
  }

  if (result.inspectionResultLink) {
    blocks.push(renderLine("console", result.inspectionResultLink));
  }

  blocks.push(renderHelp(help));
  return renderOutput(blocks);
}

function unlessUnreported(verdict: string | undefined): string | undefined {
  return verdict && verdict !== UNREPORTED ? verdict : undefined;
}
