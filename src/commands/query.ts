import { intFlag, parseArgs, stringFlag, type ParsedArgs } from "../args.js";
import { call, encodeSite } from "../api.js";
import { validationError } from "../errors.js";
import { resolveSite } from "../site.js";
import { renderDetail, renderHelp, renderLine, renderList, renderOutput } from "../toon.js";

/** Search Console finalizes data on a ~2 day lag; windows end there by default. */
const LAG_DAYS = 2;
const DAY_MS = 86_400_000;

const DIMENSIONS = ["query", "page", "country", "device", "date", "searchAppearance"] as const;
const SEARCH_TYPES = ["web", "image", "video", "news", "discover", "googleNews"] as const;

export const QUERY_HELP = `usage: gsc-axi query <site> [flags]
search analytics: clicks, impressions, CTR, average position
flags[8]:
  --days <n> (default 28), --start <YYYY-MM-DD>, --end <YYYY-MM-DD> (default today-${LAG_DAYS}),
  --dim <${DIMENSIONS.join("|")}> (comma-separated), --limit <n> (default 25),
  --type <${SEARCH_TYPES.join("|")}> (default web), --filter <dim:operator:value>, --help
examples:
  gsc-axi query example.com --days 7
  gsc-axi query example.com --dim query --limit 25
  gsc-axi query example.com --dim page,device --days 90 --filter country:equals:usa
`;

interface AnalyticsRow {
  keys?: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export async function queryCommand(argv: string[]): Promise<string> {
  const spec = {
    "--days": "string",
    "--start": "string",
    "--end": "string",
    "--dim": "string",
    "--limit": "string",
    "--type": "string",
    "--filter": "string",
  } as const;
  const parsed = parseArgs(argv, spec, "query");
  if (parsed.help) {
    return QUERY_HELP;
  }
  if (parsed.positional.length === 0) {
    throw validationError("query needs a site", [
      "gsc-axi query <site> [--days 28] [--dim query] [--limit 25]",
    ]);
  }

  const siteArg = parsed.positional[0];
  const { start, end } = resolveWindow(parsed);
  const limit = intFlag(parsed, "--limit", 25, "query");
  const type = stringFlag(parsed, "--type") ?? "web";
  if (!SEARCH_TYPES.includes(type as (typeof SEARCH_TYPES)[number])) {
    throw validationError(`unknown search type "${type}"`, [
      `valid types: ${SEARCH_TYPES.join(", ")}`,
    ]);
  }

  const dimensions = parseDimensions(stringFlag(parsed, "--dim"));
  const site = await resolveSite(siteArg);
  const path = `/webmasters/v3/sites/${encodeSite(site)}/searchAnalytics/query`;

  const body: Record<string, unknown> = {
    startDate: start,
    endDate: end,
    type,
    rowLimit: limit,
    dimensions,
  };
  const filter = stringFlag(parsed, "--filter");
  if (filter) {
    body["dimensionFilterGroups"] = [{ filters: [parseFilter(filter)] }];
  }

  const data = await call<{ rows?: AnalyticsRow[] }>(path, { method: "POST", body });
  const rows = data.rows ?? [];
  const header = [renderLine("site", site), renderLine("range", `${start} to ${end} (${type} search)`)];

  if (dimensions.length === 0) {
    if (rows.length === 0) {
      return renderOutput([
        ...header,
        "totals: no data in this range",
        renderHelp([
          `Search Console lags ~${LAG_DAYS} days; try \`gsc-axi query ${siteArg} --days 90\``,
        ]),
      ]);
    }
    return renderOutput([
      ...header,
      renderDetail("totals", {
        clicks: Math.round(rows[0].clicks),
        impressions: Math.round(rows[0].impressions),
        ctr: percent(rows[0].ctr),
        position: round1(rows[0].position),
      }),
      renderHelp([
        `Run \`gsc-axi query ${siteArg} --dim query --limit 25\` for the top queries`,
        `Run \`gsc-axi query ${siteArg} --dim date\` for the day-by-day trend`,
      ]),
    ]);
  }

  if (rows.length === 0) {
    return renderOutput([
      ...header,
      `rows: 0 rows for dimensions [${dimensions.join(",")}] in this range`,
      renderHelp(["Widen the window with --days 90, or drop --filter"]),
    ]);
  }

  // A second totals-only call so the agent sees property-wide numbers rather
  // than just the sum of this page, which otherwise prompts a follow-up call.
  const totals = await call<{ rows?: AnalyticsRow[] }>(path, {
    method: "POST",
    body: { startDate: start, endDate: end, type, rowLimit: 1, dimensions: [] },
  });

  const blocks = [...header];
  const total = totals.rows?.[0];
  if (total) {
    blocks.push(
      renderLine(
        "totals",
        `${Math.round(total.clicks)} clicks, ${Math.round(total.impressions)} impressions, ${percent(total.ctr)} ctr, ${total.position.toFixed(1)} avg position`,
      ),
    );
  }

  blocks.push(renderLine("count", `${rows.length} rows (limit ${limit})`));
  blocks.push(
    renderList(
      "rows",
      rows.map((row) => {
        const record: Record<string, unknown> = {};
        dimensions.forEach((dim, index) => {
          record[dim] = row.keys?.[index] ?? "";
        });
        record["clicks"] = Math.round(row.clicks);
        record["impressions"] = Math.round(row.impressions);
        record["ctr"] = percent(row.ctr);
        // Kept numeric rather than a fixed-decimal string so TOON emits it
        // unquoted; a quoted "14.4" reads as text in a metric column.
        record["position"] = round1(row.position);
        return record;
      }),
    ),
  );

  if (rows.length === limit) {
    blocks.push(
      renderHelp([`Showing the first ${limit} rows; raise it with \`--limit ${limit * 4}\``]),
    );
  }

  return renderOutput(blocks);
}

function parseDimensions(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw.split(",").map((part) => {
    const dim = part.trim();
    if (!DIMENSIONS.includes(dim as (typeof DIMENSIONS)[number])) {
      throw validationError(`unknown dimension "${dim}"`, [
        `valid dimensions: ${DIMENSIONS.join(", ")}`,
      ]);
    }
    return dim;
  });
}

function parseFilter(raw: string): Record<string, string> {
  const parts = raw.split(":");
  if (parts.length < 3) {
    throw validationError(`--filter must be dim:operator:value, got "${raw}"`, [
      "Example: --filter country:equals:usa",
      "Example: --filter page:contains:/blog/",
    ]);
  }
  const [dimension, operator, ...rest] = parts;
  if (!DIMENSIONS.includes(dimension as (typeof DIMENSIONS)[number])) {
    throw validationError(`unknown filter dimension "${dimension}"`, [
      `valid dimensions: ${DIMENSIONS.join(", ")}`,
    ]);
  }
  // Values may contain colons (URLs), so everything after the operator rejoins.
  return { dimension, operator, expression: rest.join(":") };
}

function resolveWindow(parsed: ParsedArgs): { start: string; end: string } {
  const days = intFlag(parsed, "--days", 28, "query");
  const end = stringFlag(parsed, "--end") ?? isoDay(Date.now() - LAG_DAYS * DAY_MS);
  const start = stringFlag(parsed, "--start") ?? isoDay(Date.parse(end) - (days - 1) * DAY_MS);

  for (const [label, value] of [["--start", start], ["--end", end]] as const) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) {
      throw validationError(`${label} must be YYYY-MM-DD, got "${value}"`, [
        "Example: gsc-axi query example.com --start 2026-07-01 --end 2026-07-28",
      ]);
    }
  }
  if (start > end) {
    throw validationError(`--start (${start}) is after --end (${end})`, [
      "Swap them, or use --days N to count back from --end",
    ]);
  }

  return { start, end };
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function percent(ratio: number): string {
  return `${(ratio * 100).toFixed(2)}%`;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
