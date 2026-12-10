"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicPhoto } from "@/lib/galleries/types";
import { errorMessage, galleryApi } from "@/lib/galleries/client/api";
interface PhotosResponse {
  photos: PublicPhoto[];
  next: number | null;
}
export function useClientPhotos({
  data,
  url,
  setSelected,
  setIndex,
  setError,
}: {
  data: object | undefined;
  url: (path: string) => string;
  setSelected: (ids: string[]) => void;
  setIndex: (index: number | null) => void;
  setError: (error: string) => void;
}) {
  const [photos, setPhotos] = useState<PublicPhoto[]>([]);
  const [setId, setSetId] = useState("");
  const [next, setNext] = useState<number | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    request.current = controller;
    setLoadingPhotos(true);
    setSelected([]);
    setPhotos([]);
    setNext(null);
    setIndex(null);
    galleryApi<PhotosResponse>(
      url(`/photos?offset=0${setId ? `&set_id=${setId}` : ""}`),
      undefined,
      "GET",
      controller.signal,
    )
      .then((value) => {
        if (controller.signal.aborted) return;
        setPhotos(value.photos);
        setNext(value.next);
        setError("");
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPhotos(false);
      });
    return () => controller.abort();
  }, [data, setId, url, setSelected, setIndex, setError]);
  function changeSet(value: string) {
    if (value === setId) return;
    request.current?.abort();
    setPhotos([]);
    setNext(null);
    setLoadingPhotos(true);
    setSelected([]);
    setIndex(null);
    setSetId(value);
  }
  async function more() {
    const controller = request.current;
    if (
      next === null ||
      loadingPhotos ||
      !controller ||
      controller.signal.aborted
    )
      return;
    setLoadingPhotos(true);
    try {
      const value = await galleryApi<PhotosResponse>(
        url(`/photos?offset=${next}${setId ? `&set_id=${setId}` : ""}`),
        undefined,
        "GET",
        controller.signal,
      );
      if (controller.signal.aborted || request.current !== controller) return;
      setPhotos((old) => [...old, ...value.photos]);
      setNext(value.next);
      setError("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (!controller.signal.aborted && request.current === controller)
        setLoadingPhotos(false);
    }
  }
  return { photos, setPhotos, setId, changeSet, next, loadingPhotos, more };
}
