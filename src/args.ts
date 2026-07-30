import { validationError } from "./errors.js";

export type FlagKind = "string" | "bool";
export type FlagSpec = Record<string, FlagKind>;

export interface ParsedArgs {
  flags: Record<string, string | true>;
  positional: string[];
  help: boolean;
}

/** Flags accepted on every command, so they are never reported as unknown. */
const GLOBAL_FLAGS = new Set(["--help", "-h"]);

/** Flags that moved, so an agent gets a targeted hint instead of a generic list. */
const RENAMED: Record<string, string> = {
  "--dimension": "--dim",
  "--dimensions": "--dim",
  "--rows": "--limit",
  "--count": "--limit",
  "--rowLimit": "--limit",
  "--force": "--yes",
};

/**
 * Parse `--flag value` pairs, rejecting anything the command did not declare.
 *
 * A silently dropped flag is worse than an error: the agent believes its output
 * was filtered and proceeds on wrong data. So unknown flags fail with exit 2 and
 * list the valid flags inline, collapsing the correction into one turn.
 */
export function parseArgs(argv: string[], spec: FlagSpec, command: string): ParsedArgs {
  const flags: Record<string, string | true> = {};
  const positional: string[] = [];
  let help = false;

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];

    if (!arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }

    const equals = arg.indexOf("=");
    const name = equals >= 0 ? arg.slice(0, equals) : arg;
    const inline = equals >= 0 ? arg.slice(equals + 1) : undefined;

    if (GLOBAL_FLAGS.has(name)) {
      help = true;
      continue;
    }

    if (!(name in spec)) {
      throw unknownFlag(name, spec, command);
    }

    if (spec[name] === "bool") {
      flags[name] = true;
      continue;
    }

    if (inline !== undefined) {
      flags[name] = inline;
      continue;
    }

    if (index + 1 >= argv.length) {
      throw validationError(`flag ${name} needs a value`, [
        `Run \`gsc-axi ${command} --help\` for usage`,
      ]);
    }

    flags[name] = argv[++index];
  }

  return { flags, positional, help };
}

function unknownFlag(name: string, spec: FlagSpec, command: string) {
  const renamed = RENAMED[name];
  if (renamed && renamed in spec) {
    return validationError(`unknown flag ${name} for \`${command}\``, [
      `${name} was renamed; use ${renamed} instead`,
    ]);
  }

  const valid = Object.keys(spec).sort();
  return validationError(`unknown flag ${name} for \`${command}\``, [
    valid.length > 0
      ? `valid flags for \`${command}\`: ${valid.join(", ")}`
      : `\`${command}\` takes no flags`,
  ]);
}

/** Read a flag as a positive integer, failing loudly on garbage input. */
export function intFlag(
  parsed: ParsedArgs,
  name: string,
  fallback: number,
  command: string,
): number {
  const raw = parsed.flags[name];
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw validationError(`${name} must be a whole number above 0, got ${String(raw)}`, [
      `Run \`gsc-axi ${command} --help\` for usage`,
    ]);
  }
  return value;
}

export function stringFlag(parsed: ParsedArgs, name: string): string | undefined {
  const raw = parsed.flags[name];
  return typeof raw === "string" ? raw : undefined;
}

export function boolFlag(parsed: ParsedArgs, name: string): boolean {
  return parsed.flags[name] === true;
}
