"use client";

import { useEffect, useRef, useState } from "react";
import { T } from "./adminTheme";
import type { AssistantStatus } from "./InboxAssistant";

export const ASSISTANT_API = "/api/admin/inbox-assistant";
const TAB_ID = "inbox_assistant_editor";
const RENEW_MS = 120_000;

type Props = {
  mode?: AssistantStatus["mode"];
  inquiries?: Record<number, string>;
  threads?: Record<string, string>;
};

async function report(target: string, editing: boolean) {
  const editorId = sessionStorage.getItem(TAB_ID) || crypto.randomUUID();
  sessionStorage.setItem(TAB_ID, editorId);
  const id = target.slice(1);
  const scope = target.startsWith("i") ? { inquiryId: Number(id) } : { threadId: id };
  const response = await fetch(ASSISTANT_API, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...scope, editorId, editing }), keepalive: true, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || !(await response.json()).ok) throw new Error("Editor activity unavailable");
}

// Only disclose which editor is active. Do not release a hold on navigation
// or tab close, since a local draft can still be waiting on this device.
export function EditorActivity({ mode, inquiries = {}, threads = {} }: Props) {
  const [failed, setFailed] = useState(false);
  const previous = useRef<string[]>([]);
  const queue = useRef(Promise.resolve());
  const targets = JSON.stringify([
    ...Object.entries(inquiries).filter(([, text]) => text.trim()).map(([id]) => "i" + id),
    ...Object.entries(threads).filter(([, text]) => text.trim()).map(([id]) => "t" + id),
  ]);
  useEffect(() => {
    const current: string[] = JSON.parse(targets);
    if (!mode || mode === "off") {
      previous.current = [];
      return;
    }
    function update(changed: string[]) {
      if (!changed.length) return;
      // A slow 'clear' must never arrive after the next edit.
      queue.current = queue.current.then(async () => {
        const results = await Promise.allSettled(changed.map(key => report(key, current.includes(key))));
        setFailed(results.some(result => result.status === "rejected"));
      });
    }
    const before = previous.current;
    previous.current = current;
    update([...current.filter(key => !before.includes(key)), ...before.filter(key => !current.includes(key))]);
    if (!current.length) return;
    const timer = window.setInterval(() => update(current), RENEW_MS);
    return () => window.clearInterval(timer);
  }, [mode, targets]);
  if (!mode || mode === "off" || !failed) return null;
  return <p role="alert" className="p-2 text-sm" style={{ color: T.red }}>
    Could not confirm draft protection. Check Gmail before replying.
  </p>;
}
