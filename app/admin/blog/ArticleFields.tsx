import { useState } from "react";
import { C } from "@/lib/colors";
import { BLOG_CATEGORIES } from "@/lib/blogCategories";
import { GRAD_SCHOOL_OPTIONS, GRAD_LOCATION_OPTIONS, GRAD_SESSION_OPTIONS } from "@/lib/portfolioSeoDescription";
import { renderPostBody } from "@/app/(professional)/blog/[slug]/postBody";
import styles from "@/app/(professional)/blog/[slug]/story.module.css";
import { T } from "../adminTheme";
import { parseJournalEntry, slugify } from "./blogFormHelpers";
import type { DraftFormFields, Photos, Source } from "./saveBlogDraft";
import { control, field, inputStyle } from "./EditorPhotos";

const tags = [...GRAD_SCHOOL_OPTIONS, ...GRAD_LOCATION_OPTIONS, ...GRAD_SESSION_OPTIONS];
const templates = [
  ["Graduation recap", "The graduate’s story", "A favorite campus stop", "Advice for your session"],
  ["University guide", "Where to take graduation photos", "Light and walking time", "What to bring"],
  ["Location guide", "What makes this spot work", "Getting there and access", "Light and weather", "A backup location"],
  ["Couples recap", "How we chose the location", "A moment from the session", "Tips for couples"],
  ["Engagement guide", "Choosing a setting", "Outfit ideas", "Planning around the light"],
  ["Proposal guide", "Picking the spot", "Timing and privacy", "A backup plan", "After the proposal"],
  ["Wedding recap", "The setting", "Ceremony moments", "Portraits and reception"],
  ["Session preparation", "Before the session", "What to wear", "What to pack"],
  ["Location comparison", "Light and scenery", "Travel and accessibility", "Which location fits your session?"],
  ["Client questions", "How early should I book?", "How should I prepare?", "What happens if the weather changes?"],
];

interface Fields {
  form: DraftFormFields;
  source: Source;
  change: (patch: Partial<DraftFormFields>) => void;
}

function Starters({ form, source, change }: Fields) {
  const [raw, setRaw] = useState("");
  function paste() {
    const parsed = parseJournalEntry(raw);
    if ((form.body || form.title) && !confirm("Replace your current title and body with this entry?")) return;
    change({ ...parsed, slug: form.slug || parsed.slug, published_at: source ? form.published_at : parsed.published_at });
    setRaw("");
  }
  return <div className="grid gap-3 sm:grid-cols-2">
    <select className={field} style={inputStyle} aria-label="Append an outline" value="" onChange={e => {
      const template = templates.find(t => t[0] === e.target.value);
      if (template) change({ body: [form.body, ...template.slice(1).map(s => "## " + s)].filter(Boolean).join("\n\n") + "\n\n" });
    }}>
      <option value="">Append an outline…</option>
      {templates.map(([name]) => <option key={name}>{name}</option>)}
    </select>
    <details>
      <summary className="mt-1 cursor-pointer min-h-11 py-3 font-semibold" style={{ color: T.link }}>Paste a journal entry</summary>
      <label>Title, optional date line, then story<textarea className={field} style={inputStyle} rows={5} value={raw}
        onChange={event => setRaw(event.target.value)} /></label>
      <button className={control} disabled={!raw.trim()} onClick={paste}>Use entry</button>
    </details>
  </div>;
}

export function ArticleFields({ form, source, change }: Fields) {
  const [manual, setManual] = useState(!!source?.slug || !!form.slug);
  return <div className="space-y-4 text-sm">
    <Starters form={form} source={source} change={change} />
    <label className="block">Title
      <input className={field + " sm:text-xl"} style={{ ...inputStyle, fontFamily: T.display }} value={form.title}
        onChange={event => {
          const title = event.target.value;
          change({ title, slug: manual || (form.slug && form.slug !== slugify(form.title)) ? form.slug : slugify(title) });
        }} />
    </label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label>Slug (URL)<input className={field} style={inputStyle} value={form.slug}
        onChange={event => {
          const slug = event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-/, "");
          setManual(!!slug); change({ slug });
        }}
        onBlur={() => { if (!manual && !form.slug) change({ slug: slugify(form.title) }); }} /></label>
      {!(source && "revision" in source) && <label>Publication date (Pacific time)
        <input className={field} type="datetime-local" style={inputStyle} value={form.published_at}
          onChange={event => change({ published_at: event.target.value })} /></label>}
    </div>
    <label className="block">Body
      <textarea className={field + " leading-relaxed"} style={inputStyle} rows={10} value={form.body}
        placeholder="Start the story with what you noticed on the session." onChange={event => change({ body: event.target.value })} />
    </label>
    <p style={{ color: T.inkSoft }}>Use blank lines between paragraphs, ## for headings and [link text](/path) for links.</p>
  </div>;
}

export function MetadataFields({ form, change }: Fields) {
  const keywords = form.meta_keywords.split(",").map(s => s.trim()).filter(Boolean);
  return <div className="space-y-4 text-sm">
    <label className="block">SEO title <span style={{ color: T.inkSoft }}>(optional)</span>
      <input className={field} style={inputStyle} placeholder={form.title || "Uses the article title"} value={form.seo_title}
        onChange={event => change({ seo_title: event.target.value })} /></label>
    <label className="block">Meta description
      <textarea rows={2} className={field} style={inputStyle} placeholder="Uses an excerpt if left blank" value={form.meta_description}
        onChange={event => change({ meta_description: event.target.value })} /></label>
    <details>
      <summary className="min-h-11 py-2 cursor-pointer font-semibold" style={{ color: T.link }}>Categories, schools and locations</summary>
      <fieldset className="flex flex-wrap gap-x-4">
        <legend>Journal archives</legend>
        {Object.values(BLOG_CATEGORIES).map(({ slug, title }) => <label key={slug} className="flex items-center gap-2 min-h-11">
          <input type="checkbox" checked={form.sites.includes(slug)} onChange={event => change({
            sites: event.target.checked ? [...form.sites, slug] : form.sites.filter(s => s !== slug),
          })} />{title.replace(" Photography Journal", "")}</label>)}
      </fieldset>
      <label>Topic tags (comma-separated)
        <input className={field} style={inputStyle} value={form.meta_keywords}
          onChange={event => change({ meta_keywords: event.target.value })} /></label>
      <div className="flex flex-wrap gap-1 mt-2">{tags.map(tag => {
        const matches = (value: string) => value.toLowerCase() === tag.toLowerCase();
        const active = keywords.some(matches);
        return <button key={tag} aria-pressed={active} className={control}
          style={active ? { color: T.actionText, background: T.action } : { background: T.inset }}
          onClick={() => change({ meta_keywords: (active ? keywords.filter(k => !matches(k)) : [...keywords, tag]).join(", ") })}>{tag}</button>;
      })}</div>
    </details>
  </div>;
}

export function ArticlePreview({ form, photos }: { form: DraftFormFields; photos: Photos }) {
  const [mode, setMode] = useState("");
  const mobile = mode === "Mobile";
  const preview = { background: C.white, color: C.ink, "--draft-ink": C.ink, "--draft-copy": C.inkSoft,
    "--draft-line": C.proBorder, "--draft-muted": C.proMuted, maxWidth: mobile ? 390 : 960 };
  return <section aria-label="Preview">
    <div className="flex flex-wrap gap-2">
      {["Desktop", "Mobile"].map(name => <button key={name} className={control} aria-pressed={mode === name}
        style={{ background: mode === name ? T.insetStrong : T.inset }} onClick={() => setMode(mode === name ? "" : name)}>{name} preview</button>)}
      {mode && <button className={control} onClick={() => setMode("")}>Close preview</button>}
    </div>
    {mode && <>
      <p className="my-3 text-sm" style={{ color: T.inkSoft }}>Article preview. Site navigation, related links and booking sections appear on the public page.</p>
      <div data-admin-theme="light" className={styles.story + " mx-auto p-5 wrap-anywhere"} style={preview}>
        <h2 className="text-3xl mb-5" style={{ fontFamily: T.display }}>{form.title || "Untitled"}</h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- accepts a blob */}
        {photos.cover?.preview && <img src={photos.cover.preview} alt={photos.cover.alt} className="w-full max-h-96 object-contain mb-6" />}
        <article className={styles.article + " mx-auto"}>{renderPostBody(form.body)}</article>
        <div className={mobile ? "columns-1" : styles.galleryGrid}>
          {photos.gallery.map((p,i) => p.preview &&
            // eslint-disable-next-line @next/next/no-img-element -- accepts a blob
            <img key={i} src={p.preview} alt={p.alt} loading="lazy" className="w-full mb-2" />)}
        </div>
      </div>
    </>}
  </section>;
}
