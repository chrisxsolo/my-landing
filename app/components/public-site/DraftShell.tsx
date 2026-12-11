import Link from "next/link";
import DraftHeader from "./DraftHeader";
import { getSiteSettings } from "@/lib/professionalData";
import { parseNavConfig } from "@/lib/navConfig";
import { Footer } from "./Sections";
import { draftPalette, editorial } from "./theme";
import styles from "./draft.module.css";
import theme from "./public-theme.module.css";
import templates from "./public-templates.module.css";
import responsive from "./responsive.module.css";
import details from "./public-details.module.css";

export default async function PublicShell({ children, showHeader = true }: {
  children: React.ReactNode;
  showHeader?: boolean;
}) {
  const settings = showHeader ? await getSiteSettings() : null;
  const config = settings?.nav_config ? parseNavConfig(settings.nav_config) : undefined;
  return <div className={`${styles.page} ${editorial.variable} ${theme.theme} ${templates.templates} ${details.details} ${responsive.responsive}`} style={draftPalette} id="top">
    <Link prefetch={false} className={styles.skipLink} href="#main-content">Skip to content</Link>
    {showHeader && <DraftHeader config={config} />}
    <div id="main-content" tabIndex={-1}>{children}</div>
    <Footer />
  </div>;
}
