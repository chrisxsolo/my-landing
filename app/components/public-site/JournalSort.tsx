"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import styles from "./journal-sort.module.css";

type SortOrder = "newest" | "oldest";
const options: { value: SortOrder; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
];

function useSortMenu(value: SortOrder) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const show = () => { setActive(options.findIndex(option => option.value === value)); setOpen(true); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) { show(); return; }
    const step = event.key === "ArrowUp" ? -1 : 1;
    setActive(event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (active + step + options.length) % options.length);
  };
  return { open, active, root, trigger, items, setOpen, close, show, onKeyDown };
}

export default function JournalSort({ value, onChange }: { value: SortOrder; onChange: (value: SortOrder) => void }) {
  const { open, active, root, trigger, items, setOpen, close, show, onKeyDown } = useSortMenu(value);
  const id = useId();
  const selected = options.find(option => option.value === value)!;
  return <div ref={root} className={styles.sort} onKeyDown={onKeyDown} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    {/* Keep focus on the active option until click toggles the menu in WebKit. */}
    <button ref={trigger} onMouseDown={event => { if (open) event.preventDefault(); }} type="button" className={styles.trigger} aria-haspopup="menu" aria-expanded={open} aria-controls={id}
      aria-label={`Sort posts: ${selected.label}`} onClick={() => open ? close() : show()}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h11M4 18h6" /></svg>
      <span>{selected.label}</span>
      <svg className={styles.chevron} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div id={id} className={styles.menu} role="menu" aria-label="Sort posts" hidden={!open}>
      {options.map((option, index) => <button key={option.value} ref={element => { items.current[index] = element; }} type="button"
        role="menuitemradio" aria-checked={value === option.value} tabIndex={open && active === index ? 0 : -1}
        className={styles.option} onClick={() => { onChange(option.value); close(); }}>
        <span>{option.label}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" style={{ visibility: value === option.value ? "visible" : "hidden" }}><path d="m5 12 4 4L19 6" /></svg>
      </button>)}
    </div>
  </div>;
}
