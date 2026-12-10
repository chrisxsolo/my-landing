import { clauseLead, type ContractBlock } from "@/lib/contracts/template";

function Block({ block }: { block: ContractBlock }) {
  if (block.kind === "title") return <h2>{block.text}</h2>;
  if (block.kind === "heading") return <h3>{block.number}. {block.text}</h3>;
  if (block.kind === "bullet") return <p className="doc-bullet">{block.text}</p>;
  if (block.kind === "clause") {
    const { lead, rest } = clauseLead(block.text);
    return <p>{block.number} {lead && <strong>{lead} </strong>}{rest}</p>;
  }
  return <p>{block.text}</p>;
}

export function AgreementText({ blocks }: { blocks: readonly ContractBlock[] }) {
  return <div className="doc-agreement">{blocks.map((block, index) => <Block key={index} block={block} />)}</div>;
}
