import type { ReactNode } from "react";
import styles from "./policy-document.module.css";

type PolicySection = { title: string; body: ReactNode };

function sectionId(title: string) {
  return title.toLowerCase().replaceAll(" ", "-");
}

export default function PolicyDocument({ title, updated, sections }: {
  title: ReactNode;
  updated: string;
  sections: PolicySection[];
}) {
  const links = sections.map((section) => (
    <li key={section.title}><a href={`#${sectionId(section.title)}`}>{section.title}</a></li>
  ));
  return (
    <main className={styles.page}>
      <header>
        <h1>{title}</h1>
        <p>Last updated: {updated}</p>
      </header>
      <div className={styles.columns}>
        <nav aria-label="Policy sections">
          <details className={styles.mobile}>
            <summary>On this page</summary>
            <ul>{links}</ul>
          </details>
          <div className={styles.desktop}>
            <p>On this page</p>
            <ul>{links}</ul>
          </div>
        </nav>
        <article>
          {sections.map(({ title: heading, body }) => (
            <section key={heading} id={sectionId(heading)} tabIndex={-1}>
              <h2>{heading}</h2>
              <div>{body}</div>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
