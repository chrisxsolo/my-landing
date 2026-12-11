import Link from "next/link";
import styles from "./guideReading.module.css";

export default function GuideJumpLinks({ label, links }: {
  label: string;
  links: { title: string; href: string }[];
}) {
  if (links.length === 0) return null;
  return (
    <details className={styles.jump}>
      <summary>{label}</summary>
      <nav aria-label={label}>
        <ol>
          {links.map(({ title, href }) => <li key={href}><Link href={href}>{title}</Link></li>)}
        </ol>
      </nav>
    </details>
  );
}
