"use client";
// The contract's words laid out for reading: a title, numbered headings,
// clauses with their lead-in in bold, bullets and paragraphs. Everything is
// rendered as text, never as HTML, and a field that still has no value keeps
// its [MARKER], outlined so it cannot be missed.

import { useMemo, type ReactNode } from "react";
import { T } from "@/app/admin/adminTheme";
import { clauseLead, contractBlocks, type ContractBlock } from "@/lib/contracts/template";

/** The same shape lib/contracts/template.ts reads as a field; the capture keeps each marker when the text is split. */
const MARKER = /(\[[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*\])/;

const numberStyle = { fontFamily: T.mono, color: T.amber, fontSize: 12, letterSpacing: "0.04em" } as const;

/** Text with every unfilled marker set apart. Split on a capture, the odd pieces are the markers. */
function withMarkers(text: string): ReactNode[] {
  return text.split(MARKER).map((piece, index) => (index % 2 === 0 ? piece : (
    <mark key={index} title="This field has no value yet" className="rounded px-1 font-semibold"
      style={{ background: T.amberBg, color: T.amber, border: `1px dashed ${T.amberBorder}`, fontFamily: T.mono, fontSize: "0.85em" }}>
      {piece}
    </mark>
  )));
}

function Block({ block }: { block: ContractBlock }) {
  if (block.kind === "title") return <h3 className="text-2xl leading-tight" style={{ color: T.ink, fontFamily: T.display }}>{withMarkers(block.text)}</h3>;
  if (block.kind === "heading") {
    return (
      <h4 className="mt-7 flex items-baseline gap-3 text-base font-semibold" style={{ color: T.ink, fontFamily: T.display }}>
        <span style={numberStyle}>{block.number.padStart(2, "0")}</span><span>{withMarkers(block.text)}</span>
      </h4>
    );
  }
  if (block.kind === "bullet") {
    return <p className="relative mt-2 pl-5"><span aria-hidden className="absolute left-0" style={{ color: T.amber }}>•</span>{withMarkers(block.text)}</p>;
  }
  if (block.kind === "clause") {
    const { lead, rest } = clauseLead(block.text);
    return (
      <p className="mt-3">
        <span style={numberStyle}>{block.number}</span>{" "}
        {lead && <strong style={{ color: T.ink }}>{lead}{" "}</strong>}{withMarkers(rest)}
      </p>
    );
  }
  return <p className="mt-3">{withMarkers(block.text)}</p>;
}

export function ContractPreview({ text }: { text: string }) {
  const blocks = useMemo(() => contractBlocks(text), [text]);
  if (!blocks.length) return <p className="text-sm" style={{ color: T.inkSoft }}>This contract has no text yet.</p>;
  return (
    <div className="break-words text-sm leading-relaxed" style={{ color: T.inkSoft }}>
      {blocks.map((block, index) => <Block key={index} block={block} />)}
    </div>
  );
}
