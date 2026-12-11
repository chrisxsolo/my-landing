import DraftShell from "@/app/components/public-site/DraftShell";
import styles from "@/app/components/public-site/link-hub.module.css";

export default function LinksLayout({ children }: { children: React.ReactNode }) {
  return <DraftShell showHeader={false}><main className={styles.hub}>{children}</main></DraftShell>;
}
