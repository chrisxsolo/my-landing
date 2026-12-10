"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  galleryApi,
  GalleryApiError,
  errorMessage,
} from "@/lib/galleries/client/api";
import {
  proofingSchema,
  type ProofingSettings,
} from "@/lib/galleries/settings";
import type { FavoriteList } from "@/lib/galleries/proofing/types";
interface Response {
  lists: FavoriteList[];
  settings: ProofingSettings;
}
export function useFavorites(url: (path: string) => string, enabled: boolean) {
  const [lists, setLists] = useState<FavoriteList[]>([]);
  const [settings, setSettings] = useState(() => proofingSchema.parse({}));
  const [activeId, setActiveId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = useRef(lists);
  const inFlight = useRef(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const result = await galleryApi<Response>(
        url("/favorites"),
        undefined,
        "GET",
        signal,
      );
      if (signal?.aborted) return;
      current.current = result.lists;
      setLists(result.lists);
      setSettings(result.settings);
      setActiveId((old) =>
        result.lists.some((list) => list.id === old)
          ? old
          : (result.lists[0]?.id ?? ""),
      );
    },
    [url],
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, enabled]);
  async function write(payload: Record<string, unknown>, create = false) {
    if (inFlight.current || !enabled || loading) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let list = current.current.find((row) => row.id === activeId);
      if (!create && !list && payload.action === "set_photo") {
        const created = await galleryApi<{ list: FavoriteList }>(
          url("/favorites"),
          { name: "My favorites" },
          "POST",
        );
        list = created.list;
        current.current = [...current.current, list];
        setLists(current.current);
        setActiveId(list.id);
      }
      if (!create && !list) throw new Error("Create a favorites list first.");
      const result = await galleryApi<{ list: FavoriteList }>(
        url(`/favorites${create ? "" : `/${list!.id}`}`),
        create ? payload : { ...payload, expected_revision: list!.revision },
        create ? "POST" : "PATCH",
      );
      current.current = create
        ? [...current.current, result.list]
        : current.current.map((row) =>
            row.id === result.list.id ? result.list : row,
          );
      setLists(current.current);
      setActiveId(result.list.id);
      if (payload.action === "submit")
        setNotice("Your selections have been submitted to your photographer.");
      return true;
    } catch (cause) {
      if (cause instanceof GalleryApiError && cause.status === 409) {
        try {
          await load();
          setError(
            `${errorMessage(cause)} The latest list is shown. Review it before trying again.`,
          );
        } catch (refreshError) {
          setError(
            `${errorMessage(cause)} Could not refresh the list: ${errorMessage(refreshError)}`,
          );
        }
      } else setError(errorMessage(cause));
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const active = lists.find((list) => list.id === activeId);
  const deadlinePassed =
    !!settings.enabled &&
    !!settings.deadline &&
    Date.parse(settings.deadline) <= Date.now();
  const editable =
    !deadlinePassed &&
    !active?.locked &&
    (!active ||
      active.status === "draft" ||
      settings.allow_changes_after_submission);
  return {
    lists,
    active,
    activeId,
    setActiveId,
    settings,
    busy,
    loading,
    error,
    notice,
    editable,
    deadlinePassed,
    write,
    reload: () =>
      load()
        .then(() => setError(""))
        .catch((cause) => setError(errorMessage(cause))),
  };
}
export type Favorites = ReturnType<typeof useFavorites>;
