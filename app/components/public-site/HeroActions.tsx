"use client";
import Link from "next/link";
import { track } from "@vercel/analytics";
import styles from "./landing.module.css";

export default function HeroActions() {
  return <div className={styles.actions}>
    <Link prefetch={false} className={styles.button} href="#sessions" onClick={() => track("Homepage Hero Interaction", { action: "explore_sessions" })}>Explore sessions <span aria-hidden="true">→</span></Link>
    <Link prefetch={false} className={styles.outlineButton} href="/availability" onClick={() => track("Homepage Hero Interaction", { action: "check_availability" })}>Check availability</Link>
  </div>;
}
