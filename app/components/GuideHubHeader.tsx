import Link from "next/link";
import type { ReactNode } from "react";
import OptimizedPhoto from "./OptimizedPhoto";
import styles from "./guideReading.module.css";

type Chapter = { href: string; title: string; desc?: string };
type HeaderProps = {
  title: ReactNode;
  intro: ReactNode;
  chapters: Chapter[];
  chapterHeading: string;
  actions: ReactNode;
  photo?: { image_url: string; alt: string };
};

function ChapterLinks({ chapters }: { chapters: Chapter[] }) {
  return (
    <ul className={styles.chapters}>
      {chapters.map((chapter) => (
        <li key={chapter.href}>
          <Link href={chapter.href}>
            <span className={styles.chapterTitle}>{chapter.title}</span>
            {chapter.desc && <span className={styles.chapterDescription}>{chapter.desc}</span>}
            <span aria-hidden="true" className={styles.arrow}>→</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function GuideHubHeader({ title, intro, chapters, chapterHeading, actions, photo }: HeaderProps) {
  return (
    <header className={styles.hub}>
      <div className={photo ? styles.coverSpread : styles.textSpread}>
        <div className={styles.intro}>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        <div className={styles.index}>
          <nav aria-label={chapterHeading}>
            <h2>{chapterHeading}</h2>
            <ChapterLinks chapters={chapters.slice(0, 3)} />
            {chapters.length > 3 && (
              <details className={styles.more}>
                <summary>More guide topics</summary>
                <ChapterLinks chapters={chapters.slice(3)} />
              </details>
            )}
          </nav>
          <div className={styles.actions}>{actions}</div>
        </div>
        {photo && (
          <figure className={styles.cover}>
            <OptimizedPhoto src={photo.image_url} alt={photo.alt} sizes="(max-width: 760px) 90vw, (max-width: 1100px) 44vw, 485px" priority quality={75} />
          </figure>
        )}
      </div>
    </header>
  );
}
