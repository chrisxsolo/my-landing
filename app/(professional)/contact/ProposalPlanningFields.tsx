import { PREFERRED_TIME_OPTIONS } from "./contactOptions";
import type { ContactFormValues } from "./ContactClient";

type ProposalPlanningFieldsProps = {
  form: ContactFormValues;
  onChange: (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => void;
};

// The three things that move a proposal plan forward. All optional, and "not
// sure yet" is a fine answer to each: most people write in before the date or
// the spot is settled, and a required field here would only stop the inquiry.
export default function ProposalPlanningFields({ form, onChange }: ProposalPlanningFieldsProps) {
  return (
    <div className="contact-field-pop">
      <div className="form-row">
        <div className="contact-field">
          <label htmlFor="date" className="contact-label">Preferred date</label>
          <input id="date" name="date" type="text" placeholder="A date, a weekend, or not sure yet"
            className="contact-input" value={form.date} onChange={onChange} />
        </div>
        <div className="contact-field">
          <label htmlFor="preferredTime" className="contact-label">Approximate timing</label>
          <select id="preferredTime" name="preferredTime" className="contact-select"
            value={form.preferredTime} onChange={onChange}>
            <option value="">Not sure yet</option>
            {PREFERRED_TIME_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
      </div>
      <div className="contact-field">
        <label htmlFor="location" className="contact-label">Location or pin, if you have one</label>
        <input id="location" name="location" type="text" placeholder="Spot name, a maps link, or not sure yet"
          className="contact-input" value={form.location} onChange={onChange} />
      </div>
      <p className="contact-field-hint">
        All three are optional. If you don&rsquo;t have a plan yet, that&rsquo;s what the planning is for.
      </p>
    </div>
  );
}
