import type { Metadata } from "next";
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
  searchParams: Promise<{ preview?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const preview = query.preview === "1";
  return (
    <ClientGallery key={`${slug}:${preview}`} slug={slug} preview={preview} />
  );
}
