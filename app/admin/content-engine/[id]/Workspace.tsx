"use client";
// Workspace (spec §7.4): sticky header (name, type, state, permissions),
// guided stepper, single-scroll sections gating top-to-bottom, sticky bottom
// action bar. All durable state is server rows; refresh() refetches everything.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { checkAuth } from "@/lib/adminAuth";
import { engineApi } from "@/app/admin/content-engine/engineApi";
import { STATE_BADGES } from "@/app/admin/content-engine/stateBadge";
import EngineShell from "@/app/admin/content-engine/EngineShell";
import WorkflowStepper from "@/app/admin/content-engine/WorkflowStepper";
import type { EnginePhoto, WorkspaceData } from "@/app/admin/content-engine/engineTypes";
import { chip } from "./ui";
import FactsSection from "./FactsSection";
import LocationPanel from "./LocationPanel";
import PermissionsBar from "./PermissionsBar";
import PhotosSection from "./PhotosSection";
import GenerationSection from "./GenerationSection";
import ItemsSection from "./ItemsSection";
import ActionBar from "./ActionBar";
import LiveJournalSection from "./LiveJournalSection";
import PublicationHistory from "./PublicationHistory";
import ReconcileBanner from "./ReconcileBanner";
import RunAllBar from "./RunAllBar";

export default function Workspace({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [pendingIds,setPendingIds]=useState<string[]>([]);
  const onPending=useCallback((id:string,blocked:boolean)=>{
    setPendingIds(prev=>blocked ? [...new Set([...prev,id])] : prev.filter(value=>value!==id));
  },[]);
  const [photos, setPhotos] = useState<EnginePhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  // serverNow − Date.now(): generation leases are judged on the server clock.
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [analytics, setAnalytics] = useState<{ views: number; ctaClicks: number; perItem: Record<string, number> } | null>(null);
  // FactsSection registers its committer here so the one-click run saves the
  // facts form before a package snapshot freezes them.
  const flushFactsRef = useRef<(() => Promise<void>) | null>(null);
  const registerFlushFacts = useCallback((flush: () => Promise<void>) => {
    flushFactsRef.current = flush;
  }, []);
  const flushFacts = useCallback(
    () => flushFactsRef.current?.() ?? Promise.resolve(),
    [],
  );

  const refresh = useCallback(async () => {
    try {
      const [workspace, photoList] = await Promise.all([
        engineApi.getWorkspace(sessionId),
        engineApi.listPhotos(sessionId),
      ]);
      setData(workspace);
      setClockOffsetMs(workspace.serverNow - Date.now());
      setPhotos(photoList.photos);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not load session");
    }
    engineApi.analytics(sessionId).then(setAnalytics).catch(() => setAnalytics(null));
  }, [sessionId]);

  // Package/items only — no photo list, so polling never re-signs thumbnails.
  const refreshWorkspace = useCallback(async () => {
    try {
      const workspace = await engineApi.getWorkspace(sessionId);
      setData(workspace);
      setClockOffsetMs(workspace.serverNow - Date.now());
    } catch {
      // transient; the next poll or a full refresh tries again
    }
  }, [sessionId]);

  useEffect(() => {
    if (!checkAuth()) {
      router.replace("/admin");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount; pattern matches EngineDashboard
    void refresh();
  }, [router, refresh]);

  if (error) {
    return <EngineShell><main style={{ padding: 24, color: T.red }}>{error}</main></EngineShell>;
  }
  if (!data) {
    return <EngineShell><main style={{ padding: 24, color: T.inkSoft }}>Loading…</main></EngineShell>;
  }

  const badge = STATE_BADGES[data.state];
  const session = data.session;

  return (
    <EngineShell>
    <main style={{ maxWidth: 980, margin: "0 auto", padding: "0 24px 96px", color: T.ink }}>
      <header style={{
        position: "sticky", top: 56, zIndex: 20,
        background: "rgba(19,17,20,0.88)", backdropFilter: "blur(16px)",
        display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "14px 0", borderBottom: `1px solid ${T.border}`, marginBottom: 16,
      }}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", minWidth: 0 }}>
          <h1 style={{ fontSize: 19, margin: 0, fontFamily: T.display, fontWeight: 600 }}>
            {(session.public_display_name as string) ?? "Untitled session"}
          </h1>
          <span style={{ color: T.inkSoft, fontSize: 13 }}>
            {session.service_type as string}
            {session.school_slug ? ` · ${session.school_slug as string}` : ""}
            {data.activePackage ? ` · package #${data.activePackage.generation_number}` : ""}
          </span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {analytics !== null && (
            <span style={{ color: T.inkFaint, fontSize: 12, fontFamily: T.mono }}>{analytics.views} views · {analytics.ctaClicks} CTA</span>
          )}
          {typeof session.inquiry_id === "number" && (
            <Link href={`/admin/conversation/${session.inquiry_id}`} title="Open the inquiry conversation this session came from"
              style={{ ...chip(T.inkSoft, T.inset), textDecoration: "none", minHeight: 32, display: "inline-flex", alignItems: "center" }}>
              Inquiry ↗
            </Link>
          )}
          <Link href="/admin/content-engine/schedule" title="Upcoming scheduled publications"
            style={{ ...chip(T.inkSoft, T.inset), textDecoration: "none", minHeight: 32, display: "inline-flex", alignItems: "center" }}>
            Queue{(data.schedules?.length ?? 0) > 0 ? ` (${data.schedules!.length})` : ""}
          </Link>
          <span style={chip(badge.color, badge.bg)}>{badge.label}</span>
        </div>
      </header>

      <WorkflowStepper state={data.state} />
      <ReconcileBanner sessionId={sessionId} onChanged={refresh} />
      <LiveJournalSection published={data.published} photos={photos} onChanged={refresh} />
      <PermissionsBar session={session} sessionId={sessionId} onChanged={refresh} />
      <RunAllBar sessionId={sessionId} photos={photos} activePackage={data.activePackage}
        aiAllowed={session.ai_processing_allowed as boolean}
        flushFacts={flushFacts} onChanged={refresh} onPhotosMutated={setPhotos} />
      <FactsSection session={session} sessionId={sessionId} onSaved={refresh}
        onRegisterFlush={registerFlushFacts} />
      <LocationPanel sessionId={sessionId}
        primaryLocation={typeof session.primary_location === "string" ? session.primary_location : null} />
      <PhotosSection sessionId={sessionId} photos={photos}
        aiAllowed={session.ai_processing_allowed as boolean} onChanged={refresh}
        onPhotosMutated={setPhotos} factsKey={JSON.stringify([
          session.service_type, session.school_slug, session.primary_location, session.secondary_locations,
          photos.length, photos.filter((p) => p.excluded).length, photos.filter((p) => p.public_derivative_url).length,
        ])} />
      <GenerationSection sessionId={sessionId} session={session} activePackage={data.activePackage}
        items={data.items} aiAllowed={session.ai_processing_allowed as boolean}
        photos={photos} clockOffsetMs={clockOffsetMs} onChanged={refresh} onPoll={refreshWorkspace} />
      <ItemsSection onPending={onPending} items={data.items} photos={photos} schedules={data.schedules ?? []}
        marketingPermission={session.marketing_permission as boolean} onChanged={refresh}
        serviceType={typeof session.service_type === "string" ? session.service_type : undefined} />
      <PublicationHistory published={data.published} onChanged={refresh} viewCounts={analytics?.perItem ?? {}} />
      <ActionBar unsaved={pendingIds.length>0} items={data.items} schedules={data.schedules ?? []}
        marketingPermission={session.marketing_permission as boolean} onChanged={refresh} />
    </main>
    </EngineShell>
  );
}
