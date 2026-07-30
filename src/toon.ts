import { encode } from "@toon-format/toon";

export type Row = Record<string, unknown>;

/** Render a labeled list of uniform rows as a TOON tabular array. */
export function renderList(label: string, rows: Row[]): string {
  return encode({ [label]: rows });
}

/** Render a single labeled object as TOON, dropping empty fields. */
export function renderDetail(label: string, item: Row): string {
  const kept: Row = {};
  for (const [key, value] of Object.entries(item)) {
    if (value !== undefined && value !== null && value !== "") {
      kept[key] = value;
    }
  }
  return encode({ [label]: kept });
}

/** Render a bare `key: value` line. */
export function renderLine(key: string, value: unknown): string {
  return encode({ [key]: value });
}

/**
 * Render next-step hints. Written by hand because encode() inlines primitive
 * arrays onto one line, which reads badly for multi-command suggestions.
 */
export function renderHelp(lines: string[]): string {
  if (lines.length === 0) {
    return "";
  }
  return `help[${lines.length}]:\n${lines.map((line) => `  ${line}`).join("\n")}`;
}

/** Join TOON blocks into one payload, dropping empties. */
export function renderOutput(blocks: string[]): string {
  return blocks.filter(Boolean).join("\n");
}
