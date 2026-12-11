"use client";
import { useState, useCallback, useRef, useEffect, type KeyboardEvent } from "react";
import { C } from "@/lib/colors";

type Channel = "email" | "imessage" | "instagram" | "general";

const CHANNEL_META: Record<Channel, { label: string; emoji: string; placeholder: string }> = {
  email:     { label: "Email",     emoji: "✉️",  placeholder: "Jot rough notes, bullet points, or voice-to-text — AI will polish it into a proper email." },
  imessage:  { label: "iMessage",  emoji: "💬",  placeholder: "Type what you want to say — AI will keep it conversational and text-friendly." },
  instagram: { label: "Instagram", emoji: "📸",  placeholder: "Write your rough reply — AI will make it warm and on-brand for IG DMs." },
  general:   { label: "General",   emoji: "📝",  placeholder: "Anything — AI will clean it up and make it clear." },
};

type Props = {
  clients?: { name: string; email: string }[];
};

function useClientSuggestions() {
  const root = useRef<HTMLDivElement>(null);
  const [showClients, setShowClients] = useState(false);

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setShowClients(false);
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, []);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const input = root.current?.querySelector("input");
    if (event.key === "Escape") {
      input?.focus();
      setShowClients(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input, button"));
    if (items.length < 2) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = (items.indexOf(event.target as HTMLElement) + step + items.length) % items.length;
    items[next].focus();
  }

  return { root, showClients, setShowClients, navigate };
}

function ClientPicker({ clients, clientName, setClientName }: Required<Props> & {
  clientName: string; setClientName: (name: string) => void;
}) {
  const { root, showClients, setShowClients, navigate } = useClientSuggestions();
  const filteredClients = clients.filter(c =>
    clientName.trim().length > 0 &&
    c.name.toLowerCase().includes(clientName.toLowerCase())
  ).slice(0, 6);

  return (
    <div ref={root} className="relative" onKeyDown={navigate} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShowClients(false);
    }}>
      <input
        className="w-full px-3 py-2 rounded-lg text-sm outline-none border border-slate-200 bg-slate-50 text-slate-700"
        placeholder="Client name (optional — helps personalize the message)"
        value={clientName}
        onChange={e => { setClientName(e.target.value); setShowClients(true); }}
        onFocus={() => setShowClients(true)}
        aria-label="Client name"
        style={{ fontFamily: "inherit" }}
      />
      {showClients && filteredClients.length > 0 && (
        <div className="absolute z-10 left-0 right-0 mt-1 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
          {filteredClients.map(c => (
            <button
              key={c.email}
              type="button"
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                setClientName(c.name);
                root.current?.querySelector("input")?.focus({ preventScroll: true });
                setShowClients(false);
              }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 active:bg-slate-100 pointer-coarse:min-h-11 flex items-center gap-2"
            >
              <span className="font-semibold text-slate-800">{c.name}</span>
              <span className="text-xs text-slate-400">{c.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QuickFormatTool({ clients = [] }: Props) {
  const [channel, setChannel]         = useState<Channel>("email");
  const [clientName, setClientName]   = useState("");
  const [rawText, setRawText]         = useState("");
  const [result, setResult]           = useState("");
  const [loading, setLoading]         = useState(false);
  const [copied, setCopied]           = useState(false);
  const [error, setError]             = useState("");
  const polish = useCallback(async () => {
    if (!rawText.trim()) return;
    setLoading(true);
    setError("");
    setResult("");

    const channelHint: Record<Channel, string> = {
      email:     "Format this as a clean professional email.",
      imessage:  "Format this as a casual, friendly iMessage/text — keep it short, warm, conversational. No formal greetings needed.",
      instagram: "Format this as a warm Instagram DM reply — friendly, personal, on-brand. Short paragraphs, no stiff language.",
      general:   "Clean up and format this message clearly.",
    };

    try {
      const res = await fetch("/api/draft-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name:      clientName.trim() || "them",
          email:     "unknown@unknown.com",
          message:   rawText,
          raw_draft: rawText,
          session_type: channelHint[channel],
        }),
      });
      const json = await res.json();
      if (json.draft) setResult(json.draft);
      else setError(json.error ?? "Polish failed");
    } catch {
      setError("Request failed");
    } finally {
      setLoading(false);
    }
  }, [rawText, clientName, channel]);

  function copy() {
    if (!result) return;
    navigator.clipboard.writeText(result).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function reset() {
    setRawText("");
    setResult("");
    setError("");
    setClientName("");
  }

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
      <div className="h-[3px]" style={{ background: C.admin.action, color: C.admin.actionText }} />
      <div className="p-5 space-y-4">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-widest" style={{ color: C.admin.violet }}>Quick Format</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Paste rough notes or voice-to-text — AI polishes it instantly.</p>
          </div>
          {(rawText || result) && (
            <button onClick={reset} className="text-[11px] font-bold text-slate-400 hover:text-slate-600">
              Clear
            </button>
          )}
        </div>

        {/* Channel picker */}
        <div className="flex gap-1.5 flex-wrap">
          {(Object.keys(CHANNEL_META) as Channel[]).map(ch => {
            const meta = CHANNEL_META[ch];
            const active = channel === ch;
            return (
              <button
                key={ch}
                onClick={() => setChannel(ch)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-bold transition-all"
                style={active
                  ? { background: C.admin.action, color: C.admin.actionText }
                  : { background: C.admin.inset, color: C.admin.inkSoft, border: `1px solid ${C.admin.border}` }
                }
              >
                <span>{meta.emoji}</span> {meta.label}
              </button>
            );
          })}
        </div>

        {/* Client name (optional) */}
        <ClientPicker clients={clients} clientName={clientName} setClientName={setClientName} />

        {/* Raw input */}
        <textarea
          rows={5}
          className="w-full px-3 py-2 rounded-lg text-sm outline-none border border-slate-200 bg-slate-50 text-slate-700 resize-none"
          placeholder={CHANNEL_META[channel].placeholder}
          value={rawText}
          onChange={e => setRawText(e.target.value)}
          style={{ fontFamily: "inherit" }}
        />

        {/* Polish button */}
        <button
          onClick={polish}
          disabled={loading || !rawText.trim()}
          className="w-full py-2.5 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-50"
          style={{ background: C.admin.action, color: C.admin.actionText }}
        >
          {loading ? "Polishing…" : "✨ AI Polish"}
        </button>

        {error && (
          <p className="text-xs text-red-500 font-semibold">{error}</p>
        )}

        {/* Result */}
        {result && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200">
              <p className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Polished</p>
              <button
                onClick={copy}
                className="text-[11px] font-bold px-3 py-1 rounded-lg transition-all"
                style={copied
                  ? { background: C.admin.greenBg, color: C.admin.green }
                  : { background: C.p1_08, color: C.admin.violet }
                }
              >
                {copied ? "✓ Copied!" : "Copy"}
              </button>
            </div>
            <div className="p-3">
              <textarea
                rows={6}
                className="w-full text-sm text-slate-700 bg-transparent outline-none resize-none"
                value={result}
                onChange={e => setResult(e.target.value)}
                style={{ fontFamily: "inherit" }}
              />
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
