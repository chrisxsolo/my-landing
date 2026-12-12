"use client";
import { useEffect, useMemo, useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { coalescedTask } from "@/lib/galleries/client/coalescedTask";
import { uploadStore } from "@/lib/galleries/client/uploadStore";
import type { AdminPhoto } from "./PhotoGrid";
import type { Toast } from "./ui";
interface PhotoPage {
  photos: AdminPhoto[];
  memberships: { set_id: string; photo_id: string }[];
  next: number | null;
}
export function useGalleryPhotos(galleryId: string, showToast: Toast) {
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [members, setMembers] = useState<PhotoPage["memberships"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useMemo(
    () =>
      coalescedTask(async () => {
        const all: AdminPhoto[] = [];
        const memberships: PhotoPage["memberships"] = [];
        let offset: number | null = 0;
        try {
          do {
            const data: PhotoPage = await galleryApi(
              `/api/admin/galleries/${galleryId}/photos?offset=${offset}`,
            );
            all.push(...data.photos);
            memberships.push(...data.memberships);
            offset = data.next;
          } while (offset !== null);
          setPhotos(all);
          setMembers(memberships);
          setError("");
        } catch (cause) {
          setError(errorMessage(cause));
          showToast(errorMessage(cause), false);
        } finally {
          setLoading(false);
        }
      }),
    [galleryId, showToast],
  );
  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout>;
    const listener = (event: Event) => {
      if ((event as CustomEvent).detail !== galleryId) return;
      clearTimeout(timer);
      // A reload signs thumbnails for every page. Coalesce completions while
      // a batch is queued and refresh promptly as the final files finish.
      const queued = uploadStore.getSnapshot().some(row =>
        row.galleryId === galleryId && row.state === "queued");
      timer = setTimeout(() => void load(), queued ? 3000 : 200);
    };
    window.addEventListener("gallery-photos-updated", listener);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gallery-photos-updated", listener);
    };
  }, [load, galleryId]);
  useEffect(() => {
    if (
      !photos.some((photo) =>
        ["processing", "uploading", "queued"].includes(photo.status),
      )
    )
      return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [photos, load]);
  return { photos, members, loading, error, setError, load };
}
