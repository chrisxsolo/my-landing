import type { Metadata } from "next";
import { designSchema } from "@/lib/galleries/settings";
import ClientGallery from "../ClientGallery";
export const metadata: Metadata = {
  title: "Client Gallery | SoloXSnaps",
  description: "Your private photography collection.",
  robots: { index: false, follow: false, noarchive: true },
  openGraph: {
    title: "Client Gallery",
    description: "Your photography collection.",
    images: [],
  },
  twitter: { card: "summary", title: "Client Gallery", images: [] },
};
export default async function GalleryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string; design?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const preview = query.preview === "1";
  let draftDesign;
  if (preview && typeof query.design === "string") {
    try {
      const parsed = designSchema.safeParse(JSON.parse(query.design));
      if (parsed.success) draftDesign = parsed.data;
    } catch {
      // Invalid draft URLs fall back to the saved gallery design.
    }
  }
  return (
    <ClientGallery
      key={`${slug}:${preview}`}
      slug={slug}
      preview={preview}
      draftDesign={draftDesign}
    />
  );
}
