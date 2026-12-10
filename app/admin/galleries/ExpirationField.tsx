"use client";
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
          aria-label="Expires at (your local time)"
          type="datetime-local"
          className={s.input}
          required={policy === "custom"}
          value={value ? localDate(value) : ""}
          onChange={(e) => {
            setPolicy("custom");
            onChange(
              e.target.value ? new Date(e.target.value).toISOString() : null,
            );
          }}
        />
      )}
      <span className={s.muted}>
        Periods start now. Expiration disables access and retains photographs.
      </span>
    </Field>
  );
}

function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}
