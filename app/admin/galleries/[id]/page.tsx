import GalleryEditor from "../GalleryEditor";
export default async function GalleryEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <GalleryEditor key={id} id={id} />;
}
