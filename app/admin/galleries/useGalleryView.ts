"use client";
import { useMemo } from "react";
import { useRememberedView } from "../views/useRememberedView";
export const GALLERY_VIEW_DEFAULTS = {
  q: "", status: "all", practice: "false", category: "", year: "", client: "",
  session_from: "", session_to: "", created_from: "", sort: "updated", layout: "grid", advanced: "false",
};
export function useGalleryView(inquiryId: string) {
  const remembered = useRememberedView(`galleries${inquiryId ? `_${inquiryId}` : ""}`, GALLERY_VIEW_DEFAULTS, {
    status: ["all", "draft", "published", "archived", "expired", "deleted"], practice: ["true", "false"],
    sort: ["updated", "newest", "title", "session"], layout: ["grid", "list"], advanced: ["true", "false"],
  });
  const filters = useMemo(() => {
    const values = Object.fromEntries(Object.entries(remembered.view).filter(([key]) => !["layout", "advanced"].includes(key)));
    return { ...values, inquiry_id: inquiryId } as Omit<typeof GALLERY_VIEW_DEFAULTS, "layout" | "advanced"> & { inquiry_id: string };
  }, [remembered.view, inquiryId]);
  return { remembered, filters };
}
