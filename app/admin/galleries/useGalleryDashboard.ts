"use client";
import { useEffect, useRef, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import type { Toast } from "./ui";
export interface Dashboard {
  galleries: AdminGallery[];
  total: number;
  next: number | null;
  metrics: Record<string, number | null>;
  recent: {
    id: string;
    event: string;
    created_at: string;
    client_galleries: { title: string };
  }[];
  storage_driver: string;
}
export function useGalleryDashboard(
  filters: Record<string, string>,
  refresh: number,
  showToast: Toast,
  ready = true,
) {
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState(0);
  const request = useRef<AbortController | null>(null);
  const query = new URLSearchParams({
    ...filters,
    year: filters.year.length === 4 ? filters.year : "",
  }).toString();
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      galleryApi<Dashboard>(
        `/api/admin/galleries?${query}`,
        undefined,
        "GET",
        controller.signal,
      )
        .then((value) => {
          if (!controller.signal.aborted) {
            setData(value);
            setCheckedAt(Date.now());
          }
        })
        .catch((cause) => {
          if (!controller.signal.aborted) {
            setError(errorMessage(cause));
            showToast(errorMessage(cause), false);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, filters, refresh, showToast, ready]);
  function reset() {
    request.current?.abort();
    setData(undefined);
    setLoading(true);
    setError("");
  }
  async function more() {
    const controller = request.current;
    if (
      data?.next == null ||
      loading ||
      !controller ||
      controller.signal.aborted
    )
      return;
    setLoading(true);
    try {
      const next = await galleryApi<Dashboard>(
        `/api/admin/galleries?${query}&offset=${data.next}`,
        undefined,
        "GET",
        controller.signal,
      );
      if (controller.signal.aborted || request.current !== controller) return;
      setData({ ...next, galleries: [...data.galleries, ...next.galleries] });
      setCheckedAt(Date.now());
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(errorMessage(cause));
        showToast(errorMessage(cause), false);
      }
    } finally {
      if (!controller.signal.aborted && request.current === controller)
        setLoading(false);
    }
  }
  return { data, error, loading, more, reset, checkedAt };
}
