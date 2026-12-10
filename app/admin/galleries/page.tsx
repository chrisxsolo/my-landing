import GalleriesPageClient from "./GalleriesPageClient";
export default async function GalleriesPage({
  searchParams,
}: {
  searchParams: Promise<{ inquiry?: string }>;
}) {
  const { inquiry } = await searchParams;
  return (
    <GalleriesPageClient
      inquiryId={inquiry && /^\d+$/.test(inquiry) ? inquiry : ""}
    />
  );
}
