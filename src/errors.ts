import { AxiError, exitCodeForError } from "axi-sdk-js";

export type ErrorCode =
  | "AUTH_REQUIRED"
  | "MISSING_SCOPE"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "GWS_NOT_INSTALLED"
  | "NETWORK"
  | "UNKNOWN";

export { AxiError, exitCodeForError };

const REAUTH = "gws auth login --scopes \"...,https://www.googleapis.com/auth/webmasters\"";

/**
 * Translate a Search Console API error response into an AxiError.
 *
 * Google returns the same 403 for "your token lacks the scope" and "this
 * account is not a verified owner of the property", which need completely
 * different fixes, so the message body decides which suggestion to emit.
 */
export function mapApiError(status: number, message: string): AxiError {
  if (status === 401) {
    return new AxiError(
      `authentication rejected: ${message}`,
      "AUTH_REQUIRED",
      [`Token may be revoked. Re-authenticate with \`${REAUTH}\``],
    );
  }

  if (status === 403) {
    if (/insufficient|scope/i.test(message)) {
      return new AxiError(`missing the webmasters scope: ${message}`, "MISSING_SCOPE", [
        `Run \`${REAUTH}\``,
        "Note --scopes replaces the whole set, so re-list your existing scopes too",
      ]);
    }
    return new AxiError(`access denied: ${message}`, "FORBIDDEN", [
      "Confirm this Google account is a verified owner or user of the property",
      "Run `gsc-axi sites` to see which properties are readable and at what permission level",
    ]);
  }

  if (status === 404) {
    return new AxiError(`not found: ${message}`, "NOT_FOUND", [
      "Run `gsc-axi sites` to list properties you can access",
    ]);
  }

  if (status === 429) {
    return new AxiError("Search Console API quota exceeded", "RATE_LIMITED", [
      "URL inspection is capped at 2000/day and 600/minute per property",
      "Wait for the quota window to reset, then retry",
    ]);
  }

  if (status === 400) {
    return new AxiError(`invalid request: ${message}`, "VALIDATION_ERROR");
  }

  return new AxiError(`Search Console API error (${status}): ${message}`, "UNKNOWN");
}

export function gwsNotInstalledError(): AxiError {
  return new AxiError(
    "gws CLI is not installed - gsc-axi reuses its Google credentials",
    "GWS_NOT_INSTALLED",
    [
      "Install it with `npm i -g @googleworkspace/cli`",
      `Then run \`${REAUTH}\``,
    ],
  );
}

export function noCredentialsError(detail: string): AxiError {
  return new AxiError(`could not read Google credentials: ${detail}`, "AUTH_REQUIRED", [
    `Run \`${REAUTH}\``,
  ]);
}

export function networkError(detail: string): AxiError {
  return new AxiError(`could not reach the Search Console API: ${detail}`, "NETWORK");
}

export function validationError(message: string, suggestions: string[] = []): AxiError {
  return new AxiError(message, "VALIDATION_ERROR", suggestions);
}
