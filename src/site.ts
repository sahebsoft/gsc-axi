import { call } from "./api.js";
import { validationError } from "./errors.js";

export interface SiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

export async function listSites(): Promise<SiteEntry[]> {
  const data = await call<{ siteEntry?: SiteEntry[] }>("/webmasters/v3/sites");
  return data.siteEntry ?? [];
}

/**
 * Map a bare domain onto a real property identifier.
 *
 * Search Console properties come in two shapes (`sc-domain:example.com` and URL
 * prefixes like `https://www.example.com/`), and a site usually has several
 * registered at once. Candidates are tried in canonical order so the mapping is
 * deterministic, and every command echoes the resolved identifier back so the
 * agent can see which one answered.
 */
export async function resolveSite(name: string, entries?: SiteEntry[]): Promise<string> {
  const sites = entries ?? (await listSites());
  const urls = sites.map((entry) => entry.siteUrl);

  if (urls.includes(name)) {
    return name;
  }

  const candidates = [
    `sc-domain:${name}`,
    `https://${name}/`,
    `http://${name}/`,
    `https://www.${name}/`,
    `http://www.${name}/`,
  ];
  for (const candidate of candidates) {
    if (urls.includes(candidate)) {
      return candidate;
    }
  }

  const bare = name.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const partial = urls.filter((url) => url.includes(bare));
  if (partial.length === 1) {
    return partial[0];
  }
  if (partial.length > 1) {
    throw validationError(`site "${name}" is ambiguous, matches ${partial.length} properties`, [
      `Use the exact identifier: ${partial.join(", ")}`,
    ]);
  }

  throw validationError(`no Search Console property matches "${name}"`, [
    `Run \`gsc-axi sites\` to list the ${urls.length} properties on this account`,
  ]);
}
