"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ClientResource,
  ClientResources as Resources,
} from "@/lib/clientResources";
import { T } from "./adminTheme";

const GROUPS = [
  { key: "invoices", label: "Invoices" },
  { key: "contracts", label: "Contracts" },
  { key: "galleries", label: "Client galleries" },
] as const;

function ResourceLink({ resource }: { resource: ClientResource }) {
  return (
    <a
      href={resource.href}
      className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs hover:opacity-80 focus-visible:outline-2"
      style={{ background: T.inset, color: T.ink }}
    >
      <span className="min-w-0 break-words">
        {resource.label}
        {resource.practice && (
          <span style={{ color: T.amber }}> · Practice</span>
        )}
      </span>
      <span
        className="flex-shrink-0 text-[10px] capitalize"
        style={{ color: T.blue }}
      >
        {resource.status.replaceAll("_", " ")} →
      </span>
    </a>
  );
}

export default function ClientResources({
  inquiryId,
  refreshKey = 0,
  children,
  showToast,
}: {
  inquiryId: number;
  refreshKey?: number;
  children?: (resources: Resources | undefined, documents: React.ReactNode) => React.ReactNode;
  showToast: (message: string, ok?: boolean) => void;
}) {
  const [result, setResult] = useState<{
    id: number;
    data?: Resources;
    error?: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const toast = useRef(showToast);
  useEffect(() => {
    toast.current = showToast;
  }, [showToast]);
  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    async function load() {
      const current = ++sequence;
      try {
        const response = await fetch(
          `/api/admin/inquiries/${inquiryId}/resources`,
          { cache: "no-store", signal: controller.signal },
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error ?? "Could not load client documents.");
        if (!controller.signal.aborted && current === sequence)
          setResult({ id: inquiryId, data });
      } catch (error) {
        if (controller.signal.aborted || current !== sequence) return;
        console.error("[ClientResources] Load failed", error);
        const message =
          error instanceof Error
            ? error.message
            : "Could not load client documents.";
        setResult({ id: inquiryId, error: message });
        toast.current(message, false);
      }
    }
    void load();
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
    };
  }, [inquiryId, refreshKey, retry]);
  const current = result?.id === inquiryId ? result : null;
  const documents = (
    <section
      aria-label="Client documents and galleries"
      className="mt-4 pt-3 space-y-3"
      style={{ borderTop: `1px solid ${T.border}`, color: T.inkSoft }}
    >
      <h3
        className="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color: T.ink }}
      >
        Documents & galleries
      </h3>
      {!current && (
        <p className="text-xs" role="status">
          Loading client documents…
        </p>
      )}
      {current?.error && (
        <div role="alert" className="text-xs" style={{ color: T.red }}>
          {current.error}{" "}
          <button
            className="underline"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      )}
      {current?.data &&
        GROUPS.map(({ key, label }) => (
          <div key={key} className="space-y-1.5">
            <h4 className="text-[11px] font-semibold">{label}</h4>
            {current.data![key].length ? (
              current.data![key].map((resource) => (
                <ResourceLink key={resource.id} resource={resource} />
              ))
            ) : (
              <p className="text-xs">No {label.toLowerCase()} linked yet.</p>
            )}
          </div>
        ))}
      <a
        href={`/admin/galleries?inquiry=${inquiryId}`}
        className="inline-block text-xs font-semibold underline"
        style={{ color: T.blue }}
      >
        Open client galleries →
      </a>
    </section>
  );
  return children ? children(current?.data, documents) : documents;
}
