import type { ReactNode } from "react";
import styles from "./guideReading.module.css";

export default function GuideLayout({ children }: { children: ReactNode }) {
  return <div className={styles.guide}>{children}</div>;
}
