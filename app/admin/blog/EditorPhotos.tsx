import { useEffect, useRef } from "react";
import { T } from "../adminTheme";
import { MAX_DRAFT_IMAGES } from "@/lib/contentPublishing/constants";
import type { Photo, Photos } from "./saveBlogDraft";

export const control = "min-h-11 px-3 text-sm rounded-lg font-semibold hover:underline disabled:opacity-50 disabled:no-underline";
export const field = "block w-full min-w-0 mt-1 min-h-11 px-3 py-2 text-base font-normal rounded-lg border bg-white text-slate-900";
export const inputStyle = { borderColor: T.controlBorder, colorScheme: "light" };
const types = ["image/jpeg", "image/webp", "image/png", "image/avif"];

export function usePhotoCleanup(photos: Photos) {
  const urls = useRef<string[]>([]);
  useEffect(() => {
    const next = [photos.cover, ...photos.gallery].flatMap(p => p && "file" in p && p.preview ? [p.preview] : []);
    urls.current.filter(url => !next.includes(url)).forEach(url => URL.revokeObjectURL(url));
    urls.current = next;
  }, [photos]);
  useEffect(() => () => urls.current.forEach(url => URL.revokeObjectURL(url)), []);
}

type Props = { photos: Photos; onChange: (next: Photos) => void; showToast: (message: string, ok?: boolean) => void; busy: boolean };

function filePhoto(file: File): Photo { return { file, preview: URL.createObjectURL(file), alt: "" }; }

function PhotoField({ name, photo, update, remove, children }: {
  name: string; photo: Photo; update: (alt: string) => void; remove: () => void; children?: React.ReactNode;
}) {
  return <div className="flex flex-wrap items-start gap-3 py-3">
    {photo.preview ?
      // eslint-disable-next-line @next/next/no-img-element -- may be a temporary signed preview or a local blob
      <img src={photo.preview} alt={photo.alt} loading="lazy" className="w-24 h-24 object-contain rounded-md" style={{ background: T.page }} /> :
      <span className="w-24 text-sm" style={{ color: T.amber }}>Preview unavailable. Photo kept.</span>}
    <div className="flex-1 min-w-[min(100%,12rem)]">
      <label>{name} alt text<input className={field} style={inputStyle} maxLength={500} value={photo.alt}
        placeholder="Describe what’s visible" onChange={event => update(event.target.value)} /></label>
      <div className="flex flex-wrap gap-1">{children}
        <button className={control} aria-label={"Remove " + name.toLowerCase()} onClick={remove} style={{ color: T.red }}>Remove</button>
      </div>
    </div>
  </div>;
}

function Picker({ label, onFiles, multiple, busy }: { label: string; onFiles: (files: File[]) => void; multiple?: boolean; busy: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return <div className="min-w-0 flex-1">
    <button className={control + " w-full border border-dashed"} style={{ color: T.link, borderColor: T.borderStrong }}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) onFiles(Array.from(e.dataTransfer.files)); }}
      onClick={() => ref.current?.click()}>{label}</button>
    <input ref={ref} type="file" className="hidden" aria-label={label} accept={types.join(",")} multiple={multiple}
      onChange={e => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
  </div>;
}

export default function EditorPhotos({ photos, onChange, showToast, busy }: Props) {
  const { cover, gallery } = photos;
  function add(files: File[], replace = false) {
    if (!files.length || busy) return;
    if (files.some(file => !types.includes(file.type))) return showToast("Choose JPEG, PNG, WebP or AVIF photos.", false);
    if (replace && files.length > 1) return showToast("Choose a single cover photo.", false);
    if (gallery.length + (replace ? 1 : files.length + Number(!!cover)) > MAX_DRAFT_IMAGES)
      return showToast("Choose up to " + MAX_DRAFT_IMAGES + " photos.", false);
    if (replace) onChange({ cover: filePhoto(files[0]), gallery });
    else onChange({ cover, gallery: [...gallery, ...files.map(filePhoto)] });
  }
  function promote(index: number) {
    const rest = gallery.filter((_, i) => i !== index);
    onChange({ cover: gallery[index], gallery: cover ? [cover, ...rest] : rest });
  }
  function earlier(index: number) {
    const next = gallery.map((p, i) => i === index ? gallery[index - 1] : i === index - 1 ? gallery[index] : p);
    onChange({ cover, gallery: next });
  }
  return <section aria-label="Article photos" className="text-sm space-y-2">
    <div className="flex flex-col sm:flex-row gap-2">
      <Picker label={cover ? "Replace cover" : "Choose cover"} onFiles={files => add(files, true)} busy={busy} />
      <Picker label="Add gallery photos" multiple onFiles={files => add(files)} busy={busy} />
    </div>
    <p style={{ color: T.inkSoft }}>Drop photos on either button or choose files. JPEG, PNG, WebP or AVIF.</p>
    {cover && <PhotoField name="Cover photo" photo={cover} update={alt => onChange({ cover: { ...cover, alt }, gallery })}
      remove={() => onChange({ cover: null, gallery })} />}
    {gallery.map((photo, index) => <PhotoField key={photo.preview ?? index} photo={photo} name={"Gallery photo " + (index + 1)}
      update={alt => onChange({ cover, gallery: gallery.map((p, i) => i === index ? { ...p, alt } : p) })}
      remove={() => onChange({ cover, gallery: gallery.filter((_, i) => i !== index) })}>
      <button className={control} onClick={() => promote(index)}>Use as cover</button>
      {index > 0 && <button className={control} onClick={() => earlier(index)}>Move earlier</button>}
    </PhotoField>)}
  </section>;
}
