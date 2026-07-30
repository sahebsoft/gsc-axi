import { parseArgs, stringFlag } from "../args.js";
import { call } from "../api.js";
import { validationError } from "../errors.js";

export const API_HELP = `usage: gsc-axi api <path> [--method GET] [--body '<json>']
call any Search Console API path directly and return raw JSON
covers the four methods without a dedicated command: sites.get, sites.add, sites.delete, sitemaps.get
flags[3]:
  --method <verb> (default GET, or POST when --body is given), --body <json>, --help
examples:
  gsc-axi api /webmasters/v3/sites
  gsc-axi api /webmasters/v3/sites/sc-domain%3Aexample.com/sitemaps/https%3A%2F%2Fexample.com%2Fsitemap.xml
`;

export async function apiCommand(argv: string[]): Promise<string> {
  const parsed = parseArgs(argv, { "--method": "string", "--body": "string" }, "api");
  if (parsed.help) {
    return API_HELP;
  }
  if (parsed.positional.length === 0) {
    throw validationError("api needs a path", ["gsc-axi api /webmasters/v3/sites"]);
  }

  const raw = stringFlag(parsed, "--body");
  let body: unknown;
  if (raw !== undefined) {
    try {
      body = JSON.parse(raw);
    } catch (error) {
      throw validationError(`--body is not valid JSON: ${(error as Error).message}`, [
        "Wrap it in single quotes: --body '{\"key\":\"value\"}'",
      ]);
    }
  }

  const method = (stringFlag(parsed, "--method") ?? (body === undefined ? "GET" : "POST")).toUpperCase();
  const result = await call(parsed.positional[0], { method, ...(body === undefined ? {} : { body }) });
  return JSON.stringify(result, null, 2);
}
