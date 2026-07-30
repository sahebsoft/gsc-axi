import { accessToken } from "./auth.js";
import { mapApiError, networkError } from "./errors.js";

const BASE = "https://searchconsole.googleapis.com";

/** Sentinel returned instead of throwing when a caller opts into 404 tolerance. */
export const NOT_FOUND = Symbol("not-found");

interface CallOptions {
  method?: string;
  body?: unknown;
  /** Treat 404 as a value rather than an error, for idempotent deletes. */
  allow404?: boolean;
}

export async function call<T = Record<string, unknown>>(
  path: string,
  options: CallOptions & { allow404: true },
): Promise<T | typeof NOT_FOUND>;
export async function call<T = Record<string, unknown>>(
  path: string,
  options?: CallOptions,
): Promise<T>;
export async function call<T = Record<string, unknown>>(
  path: string,
  options: CallOptions = {},
): Promise<T | typeof NOT_FOUND> {
  const { method = options.body === undefined ? "GET" : "POST", body, allow404 } = options;

  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw networkError((error as Error).message);
  }

  if (!response.ok) {
    if (response.status === 404 && allow404) {
      return NOT_FOUND;
    }
    const payload = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw mapApiError(response.status, payload.error?.message ?? response.statusText);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

/** Path-encode a property identifier such as `sc-domain:example.com`. */
export function encodeSite(site: string): string {
  return encodeURIComponent(site);
}

export function sitemapPath(site: string, sitemap: string): string {
  return `/webmasters/v3/sites/${encodeSite(site)}/sitemaps/${encodeURIComponent(sitemap)}`;
}
