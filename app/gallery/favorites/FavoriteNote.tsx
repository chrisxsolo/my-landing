"use client";
import { useId, useState } from "react";
import s from "./favorites.module.css";
export default function FavoriteNote({
  value,
  filename,
  disabled,
  save,
}: {
  value: string;
  filename: string;
  disabled: boolean;
  save: (note: string) => Promise<boolean>;
}) {
  const id = useId();
  const [note, setNote] = useState(value);
  return (
    <form
      className={s.note}
      onSubmit={async (event) => {
        event.preventDefault();
        await save(note);
      }}
    >
      <label htmlFor={id}>Note for {filename}</label>
      <textarea
        id={id}
        maxLength={2000}
        rows={2}
        value={note}
        disabled={disabled}
        onChange={(e) => setNote(e.target.value)}
      />
      {!disabled && (
        <button disabled={note === value} type="submit">
          Save note
        </button>
      )}
    </form>
  );
}
