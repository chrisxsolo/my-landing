import type { ReactNode } from "react";
import AdminThemeStyles from "./AdminThemeStyles";
import UploadQueue from "./galleries/UploadQueue";
import AdminSessionBoundary from "./AdminSessionBoundary";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminSessionBoundary><AdminThemeStyles />{children}<UploadQueue /></AdminSessionBoundary>;
}
