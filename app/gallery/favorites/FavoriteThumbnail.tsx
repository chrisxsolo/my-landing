"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import type { FavoriteItem } from "@/lib/galleries/proofing/types";
export default function FavoriteThumbnail({
  item,
  photoUrl,
  open,
}: {
  item: FavoriteItem;
  photoUrl: string;
  open?: () => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState(item.preview_url);
  const [error, setError] = useState("");
  useEffect(() => {
    if (src || error || !item.available) return;
    const controller = new AbortController();
    let started = false;
    const load = () => {
      if (started) return;
      started = true;
      galleryApi<{ preview_url: string }>(
        photoUrl,
        undefined,
        "GET",
        controller.signal,
      )
        .then((value) => {
          if (!controller.signal.aborted) setSrc(value.preview_url);
        })
        .catch((cause) => {
          if (!controller.signal.aborted) setError(errorMessage(cause));
        });
    };
    if (typeof IntersectionObserver === "undefined") load();
    else {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            load();
            observer.disconnect();
          }
        },
        { rootMargin: "300px" },
      );
      if (ref.current) observer.observe(ref.current);
      return () => {
        controller.abort();
        observer.disconnect();
      };
    }
    return () => controller.abort();
  }, [src, error, item.available, photoUrl]);
  const content =
    src && item.available ? (
      <img
        src={src}
        alt={item.filename}
        loading="lazy"
        onError={() => {
          setSrc(null);
          setError("Photograph could not load.");
        }}
      />
    ) : (
      <span>
        {item.available
          ? "Loading photograph…"
          : "Photograph no longer available"}
      </span>
    );
  return (
    <span ref={ref} style={{ display: "block", minHeight: 100 }}>
      {error && item.available ? (
        <>
          <span role="status">{error}</span>
          <button
            type="button"
            aria-label={`Retry ${item.filename} thumbnail`}
            onClick={() => {
              setSrc(null);
              setError("");
            }}
            style={{
              display: "block",
              minHeight: 44,
              margin: "8px auto",
              textDecoration: "underline",
            }}
          >
            Retry photograph
          </button>
        </>
      ) : open && item.available ? (
        <button
          type="button"
          onClick={open}
          aria-label={`Open ${item.filename}`}
          style={{ display: "block", width: "100%" }}
        >
          {content}
        </button>
      ) : (
        content
      )}
    </span>
  );
}
