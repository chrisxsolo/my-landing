import type { ReactNode } from "react";
import UploadQueue from "./galleries/UploadQueue";
import AdminSessionBoundary from "./AdminSessionBoundary";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminSessionBoundary>{children}<UploadQueue /></AdminSessionBoundary>;
}
