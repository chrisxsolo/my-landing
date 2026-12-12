"use client";
import { parsePortalSchedule, portalScheduleInput } from "@/lib/portalSchedule";
import { useState } from "react";
import {
  EXPIRATION_OPTIONS,
  expirationFromPolicy,
  type ExpirationPolicy,
} from "@/lib/galleries/expiration";
import { Field, s } from "./ui";

export default function ExpirationField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [policy, setPolicy] = useState<ExpirationPolicy | "custom">(
    value ? "custom" : "never",
  );
  function choose(next: ExpirationPolicy | "custom") {
    setPolicy(next);
    if (next !== "custom") onChange(expirationFromPolicy(next));
  }
  return (
    <Field label="Gallery expiration">
      <select
        className={s.input}
        aria-label="Gallery expiration"
        value={policy}
        onChange={(e) => choose(e.target.value as ExpirationPolicy | "custom")}
      >
        {EXPIRATION_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        <option value="custom">Custom expiration date</option>
      </select>
      {(policy === "custom" || value) && (
        <input
          aria-label="Expires at (Pacific time)"
          type="datetime-local"
          className={s.input}
          required={policy === "custom"}
          value={value ? portalScheduleInput(value) : ""}
          onChange={(e) => {
            const instant = e.target.value ? parsePortalSchedule(e.target.value) : null;
            if (instant === undefined) {
              e.target.setCustomValidity("Choose a Pacific time outside a skipped or repeated hour.");
              e.target.reportValidity();
              return;
            }
            e.target.setCustomValidity("");
            setPolicy("custom");
            onChange(instant);
          }}
        />
      )}
      <span className={s.muted}>
        Times are Pacific. Periods start now. Expiration disables access and retains photographs.
      </span>
    </Field>
  );
}
