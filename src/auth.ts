import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { gwsNotInstalledError, noCredentialsError } from "./errors.js";

const execFileAsync = promisify(execFile);

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CACHE_PATH = join(homedir(), ".cache", "gsc-axi", "token.json");

/** Refresh a minute early so a token never expires mid-request. */
const EXPIRY_SKEW_MS = 60_000;

interface GwsCredentials {
  client_id: string;
  client_secret: string;
  refresh_token: string;
}

interface CachedToken {
  access_token: string;
  expires_at: number;
}

let memoized: string | undefined;

/**
 * Read the OAuth credentials that the `gws` CLI already stores.
 *
 * gsc-axi deliberately keeps no credential store of its own: re-authenticating
 * gws is what re-authenticates this tool.
 */
async function readGwsCredentials(): Promise<GwsCredentials> {
  let stdout: string;
  try {
    // --unmasked is required; without it gws prints "GOCS...-u43" placeholders.
    ({ stdout } = await execFileAsync("gws", ["auth", "export", "--unmasked"], {
      timeout: 30_000,
    }));
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      throw gwsNotInstalledError();
    }
    throw noCredentialsError(err.message);
  }

  // gws prints a keyring backend notice on stdout before the JSON body.
  const start = stdout.indexOf("{");
  if (start < 0) {
    throw noCredentialsError("no JSON object in `gws auth export` output");
  }

  let parsed: Partial<GwsCredentials>;
  try {
    parsed = JSON.parse(stdout.slice(start)) as Partial<GwsCredentials>;
  } catch {
    throw noCredentialsError("`gws auth export` did not return valid JSON");
  }

  if (!parsed.refresh_token || !parsed.client_id || !parsed.client_secret) {
    throw noCredentialsError("stored credentials are missing a refresh token");
  }

  return parsed as GwsCredentials;
}

function readCache(): CachedToken | undefined {
  try {
    const parsed = JSON.parse(readFileSync(CACHE_PATH, "utf-8")) as Partial<CachedToken>;
    if (typeof parsed.access_token === "string" && typeof parsed.expires_at === "number") {
      return parsed as CachedToken;
    }
  } catch {
    // A missing or corrupt cache is not an error; mint a fresh token instead.
  }
  return undefined;
}

function writeCache(token: CachedToken): void {
  try {
    mkdirSync(dirname(CACHE_PATH), { recursive: true });
    writeFileSync(CACHE_PATH, JSON.stringify(token), { mode: 0o600 });
  } catch {
    // Caching is an optimization; failing to persist must not fail the command.
  }
}

/** Return a valid access token, refreshing and caching it as needed. */
export async function accessToken(): Promise<string> {
  if (memoized) {
    return memoized;
  }

  const cached = readCache();
  if (cached && cached.expires_at > Date.now() + EXPIRY_SKEW_MS) {
    memoized = cached.access_token;
    return cached.access_token;
  }

  const creds = await readGwsCredentials();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: creds.client_id,
      client_secret: creds.client_secret,
      refresh_token: creds.refresh_token,
      grant_type: "refresh_token",
    }),
  });

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const detail =
      typeof body["error_description"] === "string"
        ? body["error_description"]
        : `token endpoint returned ${response.status}`;
    throw noCredentialsError(detail);
  }

  const token = body["access_token"];
  if (typeof token !== "string") {
    throw noCredentialsError("token endpoint returned no access_token");
  }

  const expiresIn = typeof body["expires_in"] === "number" ? body["expires_in"] : 3600;
  writeCache({ access_token: token, expires_at: Date.now() + expiresIn * 1000 });
  memoized = token;
  return token;
}

/** Test seam: drop the in-process token so the next call re-reads the cache. */
export function resetTokenCache(): void {
  memoized = undefined;
}
