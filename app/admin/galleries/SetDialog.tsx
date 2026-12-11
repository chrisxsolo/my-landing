"use client";
import { Modal, s } from "./ui";
export interface SetDialogValue {
  action: "create" | "rename" | "delete";
  id?: string;
  name: string;
}
export default function SetDialog({
  dialog,
  setDialog,
  busy,
  saveSet,
  error,
}: {
  dialog: SetDialogValue;
  setDialog: (dialog: SetDialogValue | undefined) => void;
  busy: boolean;
  saveSet: (event: React.FormEvent) => Promise<void>;
  error?: string;
}) {
  return (
    <Modal
      title={
        dialog.action === "delete"
          ? "Delete this set?"
          : dialog.action === "rename"
            ? "Rename set"
            : "Create a photo set"
      }
      close={() => setDialog(undefined)}
    >
      <form onSubmit={saveSet}>
        {dialog.action === "delete" ? (
          <p>Delete “{dialog.name}”? Photographs remain in the gallery.</p>
        ) : (
          <label className={s.field}>
            Set name
            <input
              required
              maxLength={120}
              className={s.input}
              value={dialog.name}
              onChange={(e) => setDialog({ ...dialog, name: e.target.value })}
            />
          </label>
        )}
        {error && <p className={s.error} role="alert">{error}</p>}
        <button
          disabled={busy}
          className={`${s.button} ${s.primary}`}
          style={{ marginTop: 20 }}
        >
          {busy
            ? "Saving…"
            : dialog.action === "delete"
              ? "Delete set"
              : "Save set"}
        </button>
      </form>
    </Modal>
  );
}
