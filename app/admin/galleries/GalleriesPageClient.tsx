"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import GalleriesTab from "./GalleriesTab";
import { C } from "@/lib/colors";
export default function GalleriesPageClient({
  inquiryId = "",
}: {
  inquiryId?: string;
}) {
  const [toast, setToast] = useState("");
  const showToast = useCallback((message: string) => setToast(message), []);
  return (
    <main style={{ background: C.document.panel, minHeight: "100vh" }}>
      <Link
        href="/admin?tab=galleries"
        className="inline-block px-6 pt-5 text-sm"
      >
        ← The Darkroom
      </Link>
      {toast && (
        <div role="status" className="px-6 py-3">
          {toast}
          <button className="ml-4 underline" onClick={() => setToast("")}>
            Dismiss
          </button>
        </div>
      )}
      <GalleriesTab showToast={showToast} inquiryId={inquiryId} />
    </main>
  );
}
