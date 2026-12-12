"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ContactFormFields from "./ContactFormFields";
import BookingIntentSummary from "./BookingIntentSummary";
import { getVisitorId, trackEvent } from "@/lib/analytics/visitor";
import { INQUIRY_SUBMISSION_STORAGE_KEY, runInquirySubmission } from "@/lib/contactSubmission";
import {
  parseBookingIntent,
  currentBookingIntent,
  hasBookingIntent,
  formatBookingIntentSummary,
  intentPrefill,
  mergeIntentPrefill,
  type BookingIntent,
} from "@/lib/bookingIntent";
import { PROPOSAL_SESSION_TYPE } from "@/lib/couplesRoutes";

export type ContactFormValues = {
  name: string;
  email: string;
  phone: string;
  instagram: string;
  sessionType: string;
  school: string;
  people: string;
  date: string;
  preferredTime: string;
  location: string;
  message: string;
  // "How did you find me?" — named apart from the ?source= page param in bookingIntent.
  foundVia: string;
  foundViaDetail: string;
};

const INITIAL_FORM: ContactFormValues = {
  name: "",
  email: "",
  phone: "",
  instagram: "",
  sessionType: "",
  school: "",
  people: "",
  date: "",
  preferredTime: "",
  location: "",
  message: "",
  foundVia: "",
  foundViaDetail: "",
};

function getInitialForm(intent: BookingIntent): ContactFormValues {
  return { ...INITIAL_FORM, ...intentPrefill(intent) };
}

// The thank-you page reads this back. Storage can be full or blocked (private
// browsing); runInquirySubmission makes sure that never fails a sent inquiry.
function rememberSubmission(payload: ContactFormValues) {
  sessionStorage.setItem(INQUIRY_SUBMISSION_STORAGE_KEY, JSON.stringify(payload));
}

// A proposal inquiry may leave the notes box empty; the API still needs a message.
const PROPOSAL_EMPTY_MESSAGE = "Surprise proposal inquiry. No extra notes yet.";

// What the visitor is inquiring about, for analytics: the session type on the
// form plus the package and source page the CTA carried. The package is dropped
// once the visitor switches to another session type. Never the name, email,
// date or location.
function inquiryEventMeta(form: ContactFormValues, intent: BookingIntent) {
  const sameSession = !intent.sessionType || intent.sessionType === form.sessionType;
  return {
    ...(form.sessionType ? { sessionType: form.sessionType } : {}),
    ...(sameSession && intent.package ? { package: intent.package } : {}),
    ...(intent.sourcePage ? { source: intent.sourcePage } : {}),
  };
}

type InquiryPayload = ContactFormValues & { intentPackage?: string; intentSource?: string };

async function sendInquiry(form: InquiryPayload, website: string, startedAt: number) {
  const response = await fetch("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // anonymousSessionId is the stitch: it ties this inquiry back to the visitor
    // session (landing page, referrer, UTM) that first brought them in.
    body: JSON.stringify({ ...form, website, renderedAt: startedAt, anonymousSessionId: getVisitorId() }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Something went wrong. Please try again.");
  }
}

function HoneypotField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" className="contact-honeypot">
      <label htmlFor="website">Website</label>
      <input
        id="website"
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export default function ContactClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const intent = useMemo(() => parseBookingIntent(searchParams), [searchParams]);
  const intentKey = searchParams.toString();
  const [form, setForm] = useState(() => getInitialForm(intent));
  const [editedFields, setEditedFields] = useState<ReadonlySet<string>>(() => new Set());
  const [prefilledFor, setPrefilledFor] = useState(intentKey);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [website, setWebsite] = useState("");
  const [startedAt] = useState(() => Date.now());
  const inquiryStartedRef = useRef(false);
  // A ref, not state: a double click fires twice before a re-render, and each
  // would otherwise post the inquiry (and its inquiry_submit event) again.
  const submittingRef = useRef(false);
  const isProposal = form.sessionType === PROPOSAL_SESSION_TYPE;
  const request = currentBookingIntent(intent, form);

  // A client-side hop to another prefilled /contact link keeps this component
  // mounted, so re-apply the prefill here (React's "adjust state on prop
  // change" pattern) — leaving anything the visitor typed alone.
  if (prefilledFor !== intentKey) {
    setPrefilledFor(intentKey);
    setForm((current) => mergeIntentPrefill(current, intent, editedFields));
  }

  function handleChange(
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) {
    const { name, value } = event.target;
    if (!inquiryStartedRef.current) {
      inquiryStartedRef.current = true;
      const next = name === "sessionType" ? { ...form, sessionType: value } : form;
      trackEvent({ event: "inquiry_start", path: "/contact", meta: inquiryEventMeta(next, intent) });
    }
    setForm((current) => ({ ...current, [name]: value }));
    setEditedFields((current) => (current.has(name) ? current : new Set(current).add(name)));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || status === "sending" || status === "sent") return;
    submittingRef.current = true;

    setStatus("sending");
    setErrorMsg("");

    // Fold the configured session details into the message so the add-ons,
    // duration, and estimated total reach the photographer — the inquiries
    // table has no dedicated columns for them.
    const summary = formatBookingIntentSummary(request);
    const notes = form.message.trim() || (isProposal ? PROPOSAL_EMPTY_MESSAGE : "");
    const message = summary ? `${summary}\n\n${notes}`.trim() : notes;
    const payload = { ...form, message };
    const meta = inquiryEventMeta(form, request);

    const result = await runInquirySubmission({
      send: () => sendInquiry({ ...payload, intentPackage: meta.package, intentSource: meta.source }, website, startedAt),
      remember: () => rememberSubmission(payload),
      onSent: () => {
        // Sent: keep the button disabled so the inquiry can't go twice.
        setStatus("sent");
        router.push("/contact/thanks");
      },
    });
    if (!result.ok) {
      submittingRef.current = false;
      setErrorMsg(result.error);
      setStatus("error");
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {hasBookingIntent(request) ? <BookingIntentSummary intent={request} /> : null}
      <HoneypotField value={website} onChange={setWebsite} />
      <ContactFormFields form={form} onChange={handleChange} />

      {errorMsg ? <p className="contact-error" role="alert">{errorMsg}</p> : null}
      <button type="submit" disabled={status === "sending" || status === "sent"} className="submit-btn">
        {status === "sending" ? "Sending..." : status === "sent" ? "Sent" : isProposal ? "Send proposal inquiry" : "Send Inquiry"}
      </button>
      <p className="contact-submit-note">
        Chris will confirm next steps by email. Sending this doesn&rsquo;t book a date or create an invoice.
      </p>
      <p className="contact-sr-only" aria-live="polite">
        {status === "sending" ? "Sending your inquiry…" : status === "sent" ? "Inquiry sent." : ""}
      </p>
    </form>
  );
}
