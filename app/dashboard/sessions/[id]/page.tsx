import type { Metadata } from "next";
import ClientSessionDashboard from "@/app/components/client-session-dashboard";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your session workspace", robots: { index: false, follow: false } };
export default async function SessionWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClientSessionDashboard sessionId={id} />;
}
