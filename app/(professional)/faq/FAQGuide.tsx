import Link from "next/link";
import type { FAQGroup } from "./faqShared";
import styles from "./faq-guide.module.css";

type PageLink = { href: string; label: string };
type Props = {
  title: string;
  introduction: string;
  related: PageLink;
  groups: FAQGroup[];
  contactCopy: string;
  links: PageLink[];
};

function topicId(topic: string) {
  return `faq-group-${topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}`;
}

function TopicLinks({ groups }: { groups: FAQGroup[] }) {
  return <ul className={styles.topics}>
    {groups.map(({ topic, items }) => <li key={topic}>
      <a href={`#${topicId(topic)}`}>{topic}<span aria-hidden="true">{items.length}</span></a>
    </li>)}
  </ul>;
}

function TopicNavigation({ groups }: { groups: FAQGroup[] }) {
  return <nav aria-label="Jump to topic" className={styles.navigation}>
    <div className={styles.desktopTopics}>
      <p className={styles.topicLabel}>Browse by topic</p>
      <TopicLinks groups={groups} />
    </div>
    <details className={styles.mobileTopics}>
      <summary>Browse by topic</summary>
      <TopicLinks groups={groups} />
    </details>
  </nav>;
}

function Questions({ group, first }: { group: FAQGroup; first: boolean }) {
  return <section id={topicId(group.topic)} className={styles.group} tabIndex={-1}>
    <h2>{group.topic}</h2>
    {group.items.map(({ q, a }, index) => <details key={q} className={styles.question} open={first && index === 0}>
      <summary>{q}</summary>
      <p>{a}</p>
    </details>)}
  </section>;
}

export default function FAQGuide({ title, introduction, related, groups, contactCopy, links }: Props) {
  return <main className={styles.page}>
    <header className={styles.intro}>
      <h1>{title.endsWith(" FAQ") ? <>{title.slice(0, -3)}<em>FAQ</em></> : title}</h1>
      <div>
        <p>{introduction}</p>
        <Link href={related.href} className={styles.textLink}>{related.label} <span aria-hidden="true">→</span></Link>
      </div>
    </header>
    <div className={styles.layout}>
      <TopicNavigation groups={groups} />
      <div className={styles.answers}>{groups.map((group, index) => <Questions key={group.topic} group={group} first={index === 0} />)}</div>
    </div>
    <footer className={styles.contact}>
      <h2>Still have a question?</h2>
      <p>{contactCopy}</p>
      <div>{links.map(link => <Link key={link.href} href={link.href} className={styles.textLink}>{link.label} <span aria-hidden="true">→</span></Link>)}</div>
    </footer>
  </main>;
}
