// The agreement's own words, laid out for reading: a title, numbered
// headings, clauses with their lead-in in bold, bullets and paragraphs.
// Everything is rendered as text; nothing in a contract is treated as HTML.

import { G } from "@/lib/portalTheme";
import { clauseLead, type ContractBlock } from "@/lib/contracts/template";

const number = { fontFamily: G.mono, color: G.accent, fontSize: 12, letterSpacing: "0.04em" } as const;

function Block({ block }: { block: ContractBlock }) {
  if (block.kind === "title") return <h2 className="gp-display text-2xl sm:text-3xl">{block.text}</h2>;
  if (block.kind === "heading") {
    return (
      <h3 className="mt-9 flex items-baseline gap-3 text-lg font-semibold" style={{ color: G.ink, fontFamily: G.display }}>
        <span style={number}>{block.number.padStart(2, "0")}</span>{block.text}
      </h3>
    );
  }
  if (block.kind === "bullet") {
    return <p className="sxs-clause relative mt-2 pl-5"><span aria-hidden className="absolute left-0" style={{ color: G.accent }}>•</span>{block.text}</p>;
  }
  if (block.kind === "clause") {
    const { lead, rest } = clauseLead(block.text);
    return (
      <p className="sxs-clause mt-4">
        <span style={number}>{block.number}</span>{" "}
        {lead && <strong style={{ color: G.ink }}>{lead} </strong>}{rest}
      </p>
    );
  }
  return <p className="sxs-clause mt-4">{block.text}</p>;
}

export function AgreementText({ blocks }: { blocks: readonly ContractBlock[] }) {
  return <div className="sxs-agreement">{blocks.map((block, index) => <Block key={index} block={block} />)}</div>;
}
