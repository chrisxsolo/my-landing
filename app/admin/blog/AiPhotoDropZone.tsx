import { useEffect, useRef, useState } from "react";
import { uploadImage } from "@/lib/uploadImage";
import { uploadToSignedTarget } from "@/lib/adminSignedUpload";
import type { BlogPostDraftDto } from "@/lib/contentPublishing/types";
import { T } from "../adminTheme";
import { publishingApi } from "../publishing/publishingApi";
import { compressForAI } from "./blogFormHelpers";
import { control } from "./EditorPhotos";

const LIMIT = 30;
type Pick = { preview: string; file: File };
type Props = {
  showToast: (text: string, ok?: boolean) => void; busy: boolean;
  run: (name: string, action: () => Promise<void>) => void;
  onDraft: (d: BlogPostDraftDto) => void; onPublished: (slug: string) => void;
  dirty: boolean; onFiles: (count: number) => void;
};

async function imageInputs(picks: Pick[], id?: string) {
  const data = new FormData();
  const originals: string[] = [];
  for (const [index, { file }] of picks.entries()) {
    const [small, large] = await Promise.all([compressForAI(file), compressForAI(file, 2000, 0.9)]);
    if (small.type !== "image/jpeg" || large.type !== "image/jpeg") throw new Error("Could not convert " + file.name + ". Try a JPEG.");
    const name = "blog-" + index + ".jpg";
    data.append("images", small, name);
    const upload = new File([large], name, { type: large.type });
    if (id) originals.push((await uploadToSignedTarget("blog-draft", id, upload)).path);
    else {
      const url = await uploadImage(upload, "blog", () => {});
      if (!url) throw new Error("Upload failed for " + file.name + ". Nothing published.");
      originals.push(url);
    }
  }
  data.set("sites", "professional");
  if (id) data.set("draftId", id);
  else data.set("originalUrls", JSON.stringify(originals));
  return { data, originals };
}

export async function generatePhotos(picks: Pick[], id?: string) {
  const { data, originals } = await imageInputs(picks, id);
  const result = await fetch("/api/ai-blog-from-photos", { method: "POST", body: data });
  if (!result.ok) {
    const detail = await result.json().catch(() => null);
    throw new Error(detail?.error || "Could not generate the article. Check the library before retrying.");
  }
  const copy = await result.json();
  if (!id) return { slug: copy.slug as string };
  const selected = (copy.selectedIndices as number[]).filter(i => Number.isInteger(i) && originals[i]);
  const order = Array.from(new Set([...selected, ...originals.map((_, i) => i)]));
  const images = order.map(index => ({ path: originals[index], alt: "" }));
  return { draft: (await publishingApi.updateDraft(id, copy.revision, { images })).draft };
}

export default function AiPhotoDropZone(props: Props) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const active = urls.current;
    return () => active.forEach(url => URL.revokeObjectURL(url));
  }, []);
  function select(next: Pick[]) {
    picks.filter(p => !next.includes(p)).forEach(p => { URL.revokeObjectURL(p.preview); urls.current.delete(p.preview); });
    props.onFiles(next.length);
    setPicks(next);
  }
  function add(files: File[]) {
    if (props.busy) return;
    if (files.length + picks.length > LIMIT || files.some(file => !file.type.startsWith("image/")))
      return props.showToast("Choose up to 30 image files.", false);
    select([...picks, ...files.map(file => {
      const preview = URL.createObjectURL(file);
      urls.current.add(preview);
      return { file, preview };
    })]);
  }
  function generate(live: boolean) {
    if (live && !confirm("Upload these photos publicly and publish the generated copy without reviewing it?")) return;
    if (!live && props.dirty && !confirm("Replace the current unsaved edits with a new private draft?")) return;
    props.run(live ? "Publishing…" : "Generating…", async () => {
      const id = live ? undefined : (await publishingApi.createDraft({ title: "", body: "", slug: "" }, "ai_photos")).draft.id;
      const result = await generatePhotos(picks, id);
      select([]);
      if (result.draft) props.onDraft(result.draft);
      else props.onPublished(result.slug);
      props.showToast(live ? "Post published" : "Private draft ready to review");
      if (live) {
        const refreshed = await fetch("/api/admin/revalidate", { method: "POST" }).catch(error => {
          console.error("[blog] Cache refresh failed", error);
          return null;
        });
        if (!refreshed?.ok) props.showToast("Published. The public cache did not refresh. Check the article before retrying.", false);
      }
    });
  }
  return <details>
    <summary className="cursor-pointer min-h-11 py-3 text-sm font-semibold" style={{ color: T.link }}>Write with AI from photos</summary>
    <p className="text-sm mb-3" style={{ color: T.inkSoft }}>Use up to 30 approved photos. AI selects up to 10 and writes a separate article.</p>
    <button className={control + " w-full border border-dashed"} onClick={() => input.current?.click()}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(Array.from(e.dataTransfer.files)); }}>Drop or choose photos</button>
    <input ref={input} className="hidden" type="file" multiple accept="image/*" onChange={e => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    {picks.length > 0 && <div className="flex flex-wrap gap-2 mt-3">
      {picks.map(({ preview }, i) => <button key={preview} aria-label={"Remove AI photo " + (i + 1)} onClick={() => select(picks.filter((_, j) => j !== i))}>
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob */}
        <img className="w-16 h-16 object-cover" src={preview} alt="" /><span className="text-sm">Remove</span>
      </button>)}
      <div className="w-full flex flex-wrap gap-2">
        <button className={control} style={{ background: T.green, color: T.actionText }} onClick={() => generate(false)}>Generate draft</button>
        <button className={control} onClick={() => generate(true)}>Generate &amp; publish now</button>
        <button className={control} onClick={() => select([])}>Clear</button>
      </div>
    </div>}
  </details>;
}
