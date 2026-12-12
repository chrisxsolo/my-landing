"use client";
import { parsePortalSchedule, portalScheduleInput } from "@/lib/portalSchedule";
import type { Dispatch, SetStateAction } from "react";
import type { ProofingSettings } from "@/lib/galleries/settings";
import { Field, s } from "../ui";
export function ProofingSettingsPanel({
  form,
  setForm,
  disabled,
}: {
  form: ProofingSettings;
  setForm: Dispatch<SetStateAction<ProofingSettings>>;
  disabled: boolean;
}) {
  const field = <K extends keyof ProofingSettings>(
    key: K,
    value: ProofingSettings[K],
  ) => setForm((old) => ({ ...old, [key]: value }));
  return (
    <section>
      <p className={s.eyebrow}>Client selections</p>
      <h2>Favorites & proofing</h2>
      <p className={s.notice}>
        Clients can keep named lists, add notes and submit their final
        selections. Download permissions are managed in gallery settings.
      </p>
      <fieldset disabled={disabled} style={{ border: 0, padding: 0 }}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.favorites_enabled}
            onChange={(e) =>
              setForm((old) => ({
                ...old,
                favorites_enabled: e.target.checked,
                enabled: e.target.checked ? old.enabled : false,
              }))
            }
          />
          Enable favorites
        </label>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.enabled}
            disabled={!form.favorites_enabled}
            onChange={(e) => field("enabled", e.target.checked)}
          />
          Accept proofing submissions
        </label>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.notes_enabled}
            onChange={(e) => field("notes_enabled", e.target.checked)}
          />
          Allow per-photo notes
        </label>
        <div className={s.form}>
          <Field label="Selection requirement">
            <select
              className={s.input}
              value={form.selection_mode}
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  selection_mode: e.target
                    .value as ProofingSettings["selection_mode"],
                  selection_limit:
                    e.target.value === "unlimited"
                      ? null
                      : (old.selection_limit ?? 30),
                }))
              }
            >
              <option value="unlimited">Unlimited</option>
              <option value="maximum">Maximum number</option>
              <option value="exact">Exact number</option>
            </select>
          </Field>
          {form.selection_mode !== "unlimited" && (
            <Field label="Number of selections">
              <input
                type="number"
                min={1}
                max={10000}
                required
                className={s.input}
                value={form.selection_limit ?? ""}
                onChange={(e) =>
                  field(
                    "selection_limit",
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              />
            </Field>
          )}
          <Field label="Selection deadline (Pacific time)">
            <input
              type="datetime-local"
              className={s.input}
              value={form.deadline ? portalScheduleInput(form.deadline) : ""}
              onChange={(e) => {
                const instant = e.target.value ? parsePortalSchedule(e.target.value) : null;
                if (instant === undefined) {
                  e.target.setCustomValidity("Choose a Pacific time outside a skipped or repeated hour.");
                  e.target.reportValidity();
                  return;
                }
                e.target.setCustomValidity("");
                field("deadline", instant);
              }}
            />
          </Field>
        </div>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.allow_changes_after_submission}
            onChange={(e) =>
              field("allow_changes_after_submission", e.target.checked)
            }
          />
          Allow changes after submission
        </label>
        <p className={s.notice}>
          Selection limits and deadlines apply when proofing submissions are
          enabled. Explicitly locked lists cannot be edited until reopened.
        </p>
      </fieldset>
    </section>
  );
}
export default ProofingSettingsPanel;
