import Link from "next/link";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { INQUIRY_SESSION_TYPES } from "@/lib/serviceRegistry";
import { COUPLES_PROPOSAL_PATH, PROPOSAL_SESSION_TYPE } from "@/lib/couplesRoutes";
import { PROPOSAL_DURATION_LABEL, PROPOSAL_PACKAGE } from "@/lib/couplesInquiry";
import { PREFERRED_TIME_OPTIONS } from "./contactOptions";
import ProposalPlanningFields from "./ProposalPlanningFields";
import {
  INQUIRY_SOURCE_DETAIL_MAX,
  INQUIRY_SOURCE_OPTIONS,
  INQUIRY_SOURCE_OTHER,
} from "@/lib/inquirySource";
import type { ContactFormValues } from "./ContactClient";

// Options come from the service registry so every sold service is bookable.
const SESSION_TYPES = INQUIRY_SESSION_TYPES;

const ELOPEMENT_SESSION_TYPE = "Elopement / Courthouse Ceremony";
const MATERNITY_SESSION_TYPE = "Maternity Session";

type ContactFormFieldsProps = {
  form: ContactFormValues;
  onChange: (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => void;
};

type FieldGroupProps = ContactFormFieldsProps;

function IdentityFields({ form, onChange }: FieldGroupProps) {
  return (
    <>
      <div className="form-row">
        <div className="contact-field">
          <label htmlFor="name" className="contact-label">Name *</label>
          <input id="name" name="name" type="text" required autoComplete="name" placeholder="Your name"
            className="contact-input" value={form.name} onChange={onChange} />
        </div>
        <div className="contact-field">
          <label htmlFor="email" className="contact-label">Email *</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@email.com"
            className="contact-input" value={form.email} onChange={onChange} />
        </div>
      </div>
      <div className="form-row">
        <div className="contact-field">
          <label htmlFor="phone" className="contact-label">Phone</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="Optional"
            className="contact-input" value={form.phone} onChange={onChange} />
        </div>
        <div className="contact-field">
          <label htmlFor="instagram" className="contact-label">Instagram</label>
          <input id="instagram" name="instagram" type="text" placeholder="@handle (optional)"
            className="contact-input" value={form.instagram} onChange={onChange} />
        </div>
      </div>
    </>
  );
}

function SessionFields({ form, onChange }: FieldGroupProps) {
  // School field is prefilled via ?school= from campus landing pages, so it
  // must stay visible even when no session type has been chosen yet.
  const showSchoolField = form.sessionType === "Graduation Portrait" || Boolean(form.school);
  // Ceremony details go in the message rather than new fields: coverage length
  // and a second location are often unsettled when someone first writes in, and
  // required fields for either would stop the inquiry.
  const showElopementHint = form.sessionType === ELOPEMENT_SESSION_TYPE;
  const showMaternityHint = form.sessionType === MATERNITY_SESSION_TYPE;
  // A proposal asks for its own short set of planning details instead of the
  // headcount and date row (see ProposalPlanningFields).
  const isProposal = form.sessionType === PROPOSAL_SESSION_TYPE;

  return (
    <>
      <div className={showSchoolField ? "form-row" : undefined}>
        <div className="contact-field">
          <label htmlFor="sessionType" className="contact-label">Session type</label>
          <select id="sessionType" name="sessionType" className="contact-select"
            value={form.sessionType} onChange={onChange}>
            <option value="">Select one</option>
            {SESSION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </div>
        {showSchoolField ? (
          <div className="contact-field contact-field-pop">
            <label htmlFor="school" className="contact-label">School / Campus</label>
            <input id="school" name="school" type="text" placeholder="UC Berkeley, SF State, etc."
              className="contact-input" value={form.school} onChange={onChange} />
          </div>
        ) : null}
      </div>
      {showSchoolField ? (
        <p className="contact-field-hint contact-field-pop">
          The <Link href="/grad-guide">graduation photo guide</Link> covers outfits, posing, and
          the best campus spots.
        </p>
      ) : null}
      {showElopementHint ? (
        <p className="contact-field-hint contact-field-pop">
          In your message, add the ceremony start time, roughly how long you&rsquo;d like covered, and
          whether you want a second nearby spot for portraits. Nothing has to be final yet.{" "}
          <Link href="/pricing/elopements">Elopement rates</Link> start at{" "}
          {formatCurrency(PRICING_CATALOG.elopement.startingPrice)}.
        </p>
      ) : null}
      {showMaternityHint ? (
        <p className="contact-field-hint contact-field-pop">
          Partner and immediate family are welcome in the session. It helps to mention how many weeks
          along you&rsquo;ll be.{" "}
          <Link href="/pricing/maternity">Maternity sessions</Link> are{" "}
          {formatCurrency(PRICING_CATALOG.maternity.price)}.
        </p>
      ) : null}
      {isProposal ? (
        <p className="contact-field-hint contact-field-pop">
          <Link href={COUPLES_PROPOSAL_PATH}>Proposal coverage</Link> is{" "}
          {formatCurrency(PROPOSAL_PACKAGE.price)} base for {PROPOSAL_DURATION_LABEL.toLowerCase()}, with travel
          added by location. Share what you know so far.
        </p>
      ) : (
      <div className="form-row">
        <div className="contact-field">
          <label htmlFor="people" className="contact-label">Number of people</label>
          <select id="people" name="people" className="contact-select" value={form.people} onChange={onChange}>
            <option value="">Select</option>
            <option value="1">Just me</option>
            <option value="2">2 people</option>
            <option value="3">3 people</option>
            <option value="4">4 people</option>
            <option value="5+">5 or more</option>
          </select>
        </div>
        <div className="contact-field">
          <label htmlFor="date" className="contact-label">Date in mind</label>
          <input id="date" name="date" type="text" placeholder="May 15, flexible, or a few options"
            className="contact-input" value={form.date} onChange={onChange} />
        </div>
      </div>
      )}
    </>
  );
}

function ScheduleFields({ form, onChange }: FieldGroupProps) {
  return (
    <div className="form-row">
      <div className="contact-field">
        <label htmlFor="preferredTime" className="contact-label">Preferred time</label>
        <select id="preferredTime" name="preferredTime" className="contact-select"
          value={form.preferredTime} onChange={onChange}>
          <option value="">No preference</option>
          {PREFERRED_TIME_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </div>
      <div className="contact-field">
        <label htmlFor="location" className="contact-label">Desired location</label>
        <input id="location" name="location" type="text" placeholder="Specific spot, or leave blank"
          className="contact-input" value={form.location} onChange={onChange} />
      </div>
    </div>
  );
}

// Optional on purpose: nothing is preselected and neither answer is required,
// so an unanswered question stays unknown instead of becoming a guess.
function SourceFields({ form, onChange }: FieldGroupProps) {
  const showDetail = form.foundVia === INQUIRY_SOURCE_OTHER;

  return (
    <div className={showDetail ? "form-row" : undefined}>
      <div className="contact-field">
        <label htmlFor="foundVia" className="contact-label">How did you find me?</label>
        <select id="foundVia" name="foundVia" className="contact-select" value={form.foundVia} onChange={onChange}>
          <option value="">Select one (optional)</option>
          {INQUIRY_SOURCE_OPTIONS.map((option) => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </select>
      </div>
      {showDetail ? (
        <div className="contact-field contact-field-pop">
          <label htmlFor="foundViaDetail" className="contact-label">Where?</label>
          <input id="foundViaDetail" name="foundViaDetail" type="text" placeholder="Optional"
            maxLength={INQUIRY_SOURCE_DETAIL_MAX} autoComplete="off"
            className="contact-input" value={form.foundViaDetail} onChange={onChange} />
        </div>
      ) : null}
    </div>
  );
}

export default function ContactFormFields(props: ContactFormFieldsProps) {
  const isProposal = props.form.sessionType === PROPOSAL_SESSION_TYPE;
  return (
    <>
      <IdentityFields {...props} />
      <SessionFields {...props} />
      {isProposal ? <ProposalPlanningFields {...props} /> : <ScheduleFields {...props} />}
      <div className="contact-field">
        <label htmlFor="message" className="contact-label">
          {isProposal ? "Anything else (optional)" : "Message *"}
        </label>
        <textarea id="message" name="message" required={!isProposal}
          placeholder={isProposal
            ? "How you picture the moment, who's in on it, or any questions."
            : "Anything else — vibe you want, questions, or whatever's on your mind."}
          className="contact-textarea" value={props.form.message} onChange={props.onChange} />
      </div>
      <SourceFields {...props} />
    </>
  );
}
