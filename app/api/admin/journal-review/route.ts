import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { getPublishedCouplesLocations } from "@/lib/couplesGuide/locations";
import { getPublishedFamilyLocations } from "@/lib/familyGuide/locations";
import { getPublishedPortraitLocations } from "@/lib/portraitGuide/locations";
import { loadKnownPlaces, loadPublishedDbGuides } from "@/lib/locations/registry";
import { guideLocationPath } from "@/lib/locations/guideCoverage";
import { journalSearch } from "@/lib/blog/journalSearch";
import { CHECKS } from "@/lib/blog/verification";
import { isSitePost } from "@/lib/blog/postSlugs";

type Db = ReturnType<typeof createSupabaseServerClient>;
async function destinations(db: Db) {
  const [places, stored] = await Promise.all([loadKnownPlaces(db), loadPublishedDbGuides(db)]);
  const pages = [
    ...getPublishedCouplesLocations().map((g) => ({ ...g, service: "couples" })),
    ...getPublishedFamilyLocations().map((g) => ({ ...g, service: "families" })),
    ...getPublishedPortraitLocations().map((g) => ({ ...g, service: "portraits" })),
    ...stored.map((g) => ({
      name: g.name,
      slug: g.locationKey,
      canonicalPath: guideLocationPath(g.guide, g.slug),
      service: g.guide === "family" ? "families" : g.guide === "portrait" ? "portraits" : "couples",
    })),
  ];
  return pages.map((g) => {
    const place = places.find((p) => p.key === g.slug);
    return {
      name: place?.name || g.name,
      aliases: place?.aliases ?? [],
      service: g.service,
      path: g.canonicalPath,
      region: place?.city,
      county: place?.county,
    };
  });
}

async function livePosts(db: Db) {
  const { data, error } = await db
    .from("blog_posts")
    .select("*")
    .eq("is_unpublished", false)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []).filter((p) => isSitePost(p));
}
async function report(db: Db, posts: Awaited<ReturnType<typeof livePosts>>) {
  const [checks, stats, photos] = await Promise.all([
    db.from(CHECKS).select("post_id,status,checked_at,issues"),
    db.rpc("journal_engagement"),
    db.from("image_library").select("image_url,alt").eq("source_type", "journal").limit(1000),
  ]);
  if (checks.error || stats.error || photos.error) throw checks.error || stats.error || photos.error;
  const used = new Set(posts.flatMap((p) => [p.cover_image_url, ...(p.extra_image_urls ?? [])]));
  const assets = photos.data ?? [];
  return {
    checks: checks.data,
    stats: stats.data,
    unused: assets.filter((a) => !used.has(a.image_url)).length,
    untagged: assets.filter((a) => !a.alt?.trim()).length,
    assetCount: assets.length,
  };
}
export async function GET(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  try {
    if (req.nextUrl.searchParams.has("search"))
      return NextResponse.json(await journalSearch(), { headers: { "Cache-Control": "private, no-store" } });
    const db = createSupabaseServerClient();
    const [guides, posts] = await Promise.all([
      destinations(db),
      req.nextUrl.searchParams.has("guidesOnly") ? [] : livePosts(db),
    ]);
    const details = req.nextUrl.searchParams.has("report") ? await report(db, posts) : {};
    return NextResponse.json({ posts, guides, ...details }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[journal] review", error);
    return NextResponse.json({ error: "Could not load the journal review." }, { status: 503 });
  }
}
export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  const id = (await req.json().catch(() => null))?.id;
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Invalid article." }, { status: 400 });
  const db = createSupabaseServerClient();
  const { data, error } = await db
    .from(CHECKS)
    .update({ due_at: new Date().toISOString(), status: "pending", attempts: 0 })
    .eq("post_id", id)
    .in("status", ["failed", "warnings", "verified"])
    .select("post_id")
    .maybeSingle();
  if (error) {
    console.error("[journal] retry", error);
    return NextResponse.json({ error: "Could not queue verification." }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "Check already queued or article unavailable." }, { status: 409 });
  return NextResponse.json({ queued: true }, { status: 202 });
}
