"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { checkAuth, useAdminAuthed } from "@/lib/adminAuth";
import { C } from "@/lib/colors";
import FollowupsPanel from "./FollowupsPanel";
export default function FollowupsPage() {
  const router = useRouter();
  const authed = useAdminAuthed();
  useEffect(() => { if (!checkAuth()) router.push("/admin"); }, [router]);
  if (!authed) return null;
  return <main className="min-h-screen px-4 py-8" style={{ background: C.page }}><div className="mx-auto max-w-3xl space-y-5"><a href="/admin" className="text-sm underline" style={{ color: C.inkSoft }}>← Admin</a><FollowupsPanel /></div></main>;
}
