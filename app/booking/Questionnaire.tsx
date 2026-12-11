"use client";
import { useState } from "react";
import { C } from "@/lib/colors";
import { answerProblem, type BookingPreparation } from "@/lib/bookingBundles/schema";

export function Questionnaire({ token, preparation, disabled = false }: { token: string; preparation: BookingPreparation; disabled?: boolean }) {
  const [saved, setSaved] = useState(preparation);
  const [answers, setAnswers] = useState(preparation.answers);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = answerProblem(saved.questions, answers);
    if (problem) { setNotice(problem); return; }
    setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/booking/${encodeURIComponent(token)}/questionnaire`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers, expected_revision: saved.revision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Your answers could not be saved.");
      setSaved(data.preparation); setAnswers(data.preparation.answers); setNotice("Your answers are saved. Thank you!");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Your answers could not be saved."); }
    finally { setBusy(false); }
  }
  return <section className="rounded-2xl border p-5 sm:p-8" style={{ borderColor: C.document.border, background: C.document.panel, color: C.document.ink }}>
    <h2 className="text-xl font-semibold">Before your session</h2>
    <p className="mt-4 whitespace-pre-wrap text-sm leading-7">{saved.prep_message}</p>
    {saved.questions.length > 0 && <form className="mt-7 space-y-5" onSubmit={submit}>
      <p className="text-sm" style={{ color: C.document.inkSoft }}>{saved.submitted_at ? "Your answers are saved. You can update them here." : "A few details will help us prepare for your session."}</p>
      {saved.questions.map((q) => <label key={q.id} className="block text-sm font-medium" htmlFor={`question-${q.id}`}>
        {q.label}{q.required ? " (required)" : " (optional)"}
        <textarea id={`question-${q.id}`} rows={3} required={q.required} maxLength={2000} disabled={disabled || busy} value={answers[q.id] ?? ""}
          onChange={(e) => setAnswers((current) => ({ ...current, [q.id]: e.target.value }))} className="mt-2 block w-full rounded-lg border p-3 font-normal" style={{ borderColor: C.document.borderStrong, background: C.document.panel }} />
      </label>)}
      {disabled ? <p className="text-sm">Photographer preview — answers cannot be submitted here.</p> : <button disabled={busy} className="rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-50" style={{ background: C.document.dark, color: C.document.paperText }}>{busy ? "Saving…" : saved.submitted_at ? "Update answers" : "Save answers"}</button>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </form>}
  </section>;
}
export default Questionnaire;
