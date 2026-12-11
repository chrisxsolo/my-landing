import type { ReactNode } from "react";
import Link from "next/link";
import { parseBody, type Block, type Inline } from "@/lib/blog/markdown";
import styles from "./story.module.css";

// React escapes text in both the article and its outline. Only the parser's
// vetted link targets can become anchors, and outline labels are text only.
function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (n.type === "text") return n.value;
    if (n.type === "strong") return <strong key={i}>{renderInline(n.children)}</strong>;
    if (n.type === "em") return <em key={i}>{renderInline(n.children)}</em>;
    if (n.internal) return <Link key={i} href={n.href}>{renderInline(n.children)}</Link>;
    return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">{renderInline(n.children)}</a>;
  });
}

const sectionId = (key: number) => `story-section-${key + 1}`;

function renderBlock(block: Block, key: number): ReactNode {
  switch (block.type) {
    case "heading":
      return block.level === 2
        ? <h2 key={key} id={sectionId(key)}>{renderInline(block.children)}</h2>
        : <h3 key={key} id={sectionId(key)}>{renderInline(block.children)}</h3>;
    case "list": {
      const items = block.items.map((item, j) => <li key={j} className={styles.item}>{renderInline(item)}</li>);
      return block.ordered
        ? <ol key={key} className={styles.list}>{items}</ol>
        : <ul key={key} className={styles.list}>{items}</ul>;
    }
    case "quote":
      return <blockquote key={key} className={styles.quote}>{renderInline(block.children)}</blockquote>;
    case "paragraph":
      return <p key={key} className={styles.paragraph}>{renderInline(block.children)}</p>;
    case "hr":
      return <hr key={key} className={styles.rule} />;
  }
}

function label(nodes: Inline[]): string {
  return nodes.map(node => node.type === "text" ? node.value : label(node.children)).join("");
}

export function storyBody(body: string) {
  const blocks = parseBody(body);
  const sections = blocks.flatMap((block, key) => {
    if (block.type !== "heading" || block.level !== 2) return [];
    const text = label(block.children).trim();
    return text ? [{ text, id: sectionId(key) }] : [];
  });
  const words = blocks.flatMap(block => block.type === "hr" ? [] : block.type === "list"
    ? block.items.map(label) : [label(block.children)]).join(" ").match(/\S+/g)?.length ?? 0;
  return { content: blocks.map(renderBlock), sections: sections.length >= 3 ? sections : [], minutes: Math.ceil(words / 220) };
}

export function renderPostBody(body: string): ReactNode[] {
  return storyBody(body).content;
}
