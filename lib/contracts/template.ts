// A contract template is plain text with [FIELD] markers, the way the
// photographer's own agreement is written. This file finds the markers,
// fills them, and reads the text's shape (headings, numbered clauses,
// bullets) so the page and the PDF lay it out the same way. Pure: no
// database, no clock.

/** [SESSION_DATE], [COUNTY]: capitals, digits and underscores. "[5 days]" is wording, not a field. */
const FIELD = /\[([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)\]/g;
const HEADING = /^(\d{1,2})\.\s+(\S.{0,80})$/;
const CLAUSE = /^(\d{1,2}\.\d{1,2})\s+(.*)$/;
const BULLET = /^\*\s+(.*)$/;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export type ContractBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; number: string; text: string }
  | { kind: "clause"; number: string; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "paragraph"; text: string };

export interface RenderedContract {
  text: string;
  /** Known fields the text uses that have no value yet. */
  missing: string[];
  /** Markers that are not fields this system fills. */
  unknown: string[];
}

/** One spelling of the text: Unix line ends, no control characters, no trailing spaces, no runs of blank lines. */
export function normalizeContractText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "").split("\n").map((line) => line.trimEnd()).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}

/** Every field marker in the text, in order of first appearance. */
export function fieldsIn(body: string): string[] {
  return [...new Set([...body.matchAll(FIELD)].map((match) => match[1]))];
}

/** A value on several lines inside a bullet becomes one bullet per line. */
function fillLine(line: string, values: Readonly<Record<string, string>>): string {
  const bullet = BULLET.test(line);
  return line.replace(FIELD, (marker, key: string) => {
    const value = (values[key] ?? "").trim();
    if (!value) return marker;
    const lines = value.split("\n").map((part) => part.trim()).filter(Boolean);
    return bullet ? lines.join("\n* ") : lines.join(" ");
  });
}

/**
 * The contract with its fields filled. A field with no value keeps its
 * marker, and is reported, so nothing unfilled is ever mistaken for text.
 */
export function renderContractText(body: string, values: Readonly<Record<string, string>>, known: readonly string[]): RenderedContract {
  const used = fieldsIn(body);
  const text = normalizeContractText(normalizeContractText(body).split("\n").map((line) => fillLine(line, values)).join("\n"));
  return {
    text,
    missing: used.filter((key) => known.includes(key) && !(values[key] ?? "").trim()),
    unknown: used.filter((key) => !known.includes(key)),
  };
}

function blockFor(line: string, first: boolean): ContractBlock {
  if (first) return { kind: "title", text: line };
  const bullet = BULLET.exec(line);
  if (bullet) return { kind: "bullet", text: bullet[1] };
  const clause = CLAUSE.exec(line);
  if (clause) return { kind: "clause", number: clause[1], text: clause[2] };
  const heading = HEADING.exec(line);
  // "1. Engagement of Photographer" is a heading; a numbered sentence is not.
  if (heading && !/[.:;]$/.test(heading[2])) return { kind: "heading", number: heading[1], text: heading[2] };
  return { kind: "paragraph", text: line };
}

/** The text as blocks, one per line that has words. The first line is the title. */
export function contractBlocks(text: string): ContractBlock[] {
  const lines = normalizeContractText(text).split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.map((line, index) => blockFor(line, index === 0));
}

/** "Services." out of "Services. Subject to the terms…", for the clause's bold lead-in. */
export function clauseLead(text: string): { lead: string; rest: string } {
  const match = /^([A-Z][A-Za-z ,'’/&-]{1,60}\.)\s+(.*)$/.exec(text);
  return match ? { lead: match[1], rest: match[2] } : { lead: "", rest: text };
}
