"use client";
import { useState } from "react";
import { Modal } from "@/app/admin/galleries/ui";
import type { Favorites } from "./useFavorites";
import shared from "../gallery.module.css";
import s from "./favorites.module.css";
export default function FavoritesPanel({
  favorites: f,
  only,
  setOnly,
  download,
  preview,
}: {
  favorites: Favorites;
  only: boolean;
  setOnly: (value: boolean) => void;
  download?: () => void;
  preview: boolean;
}) {
  const [dialog, setDialog] = useState<"create" | "rename" | "submit" | null>(
    null,
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const count = f.active?.items.length ?? 0;
  const constrained =
    f.settings.enabled && f.settings.selection_mode !== "unlimited";
  const invalidCount =
    constrained &&
    (count > f.settings.selection_limit! ||
      (f.settings.selection_mode === "exact" &&
        count !== f.settings.selection_limit));
  if (preview)
    return (
      <p className={s.preview}>
        Favorites and proofing are available in the client view. Admin preview
        does not save client selections.
      </p>
    );
  if (f.loading)
    return (
      <p className={s.preview} role="status">
        Loading your favorites…
      </p>
    );
  return (
    <section className={s.panel} aria-label="Your favorites">
      <div className={s.row}>
        <div>
          <p className={s.eyebrow}>Your shortlist</p>
          <h3>Keep the moments you love.</h3>
        </div>
        <div className={s.controls}>
          {!!f.lists.length && (
            <label>
              Favorites list
              <span className={s.selectWrap}>
                <select
                  value={f.activeId}
                  disabled={f.busy}
                  onChange={(e) => f.setActiveId(e.target.value)}
                >
                  {f.lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name} ({list.items.length})
                    </option>
                  ))}
                </select>
                <svg
                  aria-hidden="true"
                  className={s.chevron}
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </span>
            </label>
          )}
          <button
            disabled={f.busy || f.deadlinePassed}
            onClick={() => {
              setName("");
              setEmail("");
              setDialog("create");
            }}
          >
            New list
          </button>
          {f.active && (
            <button
              disabled={f.busy || !f.editable}
              onClick={() => {
                setName(f.active!.name);
                setDialog("rename");
              }}
            >
              Rename
            </button>
          )}
        </div>
      </div>
      {f.active ? (
        <>
          <div className={s.row}>
            <p className={s.progress} role="status">
              {constrained
                ? `${count} of ${f.settings.selection_limit}`
                : `${count} favorites`}
              <span>
                {constrained
                  ? f.settings.selection_mode === "exact"
                    ? "Select exactly this many photographs"
                    : "Maximum selections"
                  : "Saved in this browser"}
              </span>
            </p>
            <div className={s.controls}>
              <button aria-pressed={only} onClick={() => setOnly(!only)}>
                {only ? "Show all photographs" : "View favorites"}
              </button>
              {download && count > 0 && (
                <button onClick={download}>Download favorites ↓</button>
              )}
              {f.settings.enabled && (
                <button
                  className={s.submit}
                  disabled={
                    f.busy ||
                    !f.editable ||
                    count === 0 ||
                    invalidCount ||
                    f.active.items.some((item) => !item.available)
                  }
                  onClick={() => setDialog("submit")}
                >
                  Submit selections
                </button>
              )}
            </div>
          </div>
          {f.active.status !== "draft" && (
            <p className={s.message}>
              {f.active.status === "reviewed"
                ? "Reviewed by your photographer"
                : "Selections submitted"}
              {f.active.submitted_at
                ? ` · ${new Date(f.active.submitted_at).toLocaleString()}`
                : ""}
              .{" "}
              {f.editable
                ? "Changes return this list to draft; submit it again when ready."
                : "Contact your photographer to request changes."}
            </p>
          )}
          {f.active.locked && (
            <p className={s.message}>
              This list is locked by your photographer.
            </p>
          )}
        </>
      ) : (
        <p className={s.message}>
          Tap the heart on any photograph to save it to your favorites. You can
          also create a named list.
        </p>
      )}
      {f.settings.enabled && f.settings.deadline && (
        <p className={s.message}>
          {f.deadlinePassed ? "Selection deadline passed" : "Selections due"} ·{" "}
          {new Date(f.settings.deadline).toLocaleString()}
        </p>
      )}
      <p className={s.privacy}>
        Lists return when you use this browser. An optional email labels your
        list; it does not verify your identity or restore lists on another
        device.
      </p>
      {f.error && (
        <p role="alert" className={shared.error}>
          {f.error}{" "}
          <button onClick={() => void f.reload()}>Refresh lists</button>
        </p>
      )}
      {f.notice && (
        <p role="status" className={s.message}>
          {f.notice}
        </p>
      )}
      {dialog && (
        <Modal
          title={
            dialog === "submit"
              ? "Submit your selections?"
              : dialog === "create"
                ? "Create a favorites list"
                : "Rename your favorites list"
          }
          close={() => setDialog(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const ok =
                dialog === "submit"
                  ? await f.write({ action: "submit" })
                  : await f.write(
                      dialog === "create"
                        ? { name, email }
                        : { action: "rename", name },
                      dialog === "create",
                    );
              if (ok) setDialog(null);
            }}
          >
            {dialog === "submit" ? (
              <p className={s.message}>
                Send {count} selections from “{f.active?.name}” to your
                photographer.{" "}
                {f.settings.allow_changes_after_submission
                  ? "You can make changes and submit again."
                  : "Your photographer will need to reopen the list for any further changes."}
              </p>
            ) : (
              <>
                <label className={shared.field}>
                  List name
                  <input
                    className={shared.input}
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                {dialog === "create" && (
                  <label className={shared.field}>
                    Email (optional, for identification)
                    <input
                      type="email"
                      className={shared.input}
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            {f.error && (
              <p role="alert" className={shared.error}>
                {f.error}
              </p>
            )}
            <button className={shared.button} disabled={f.busy}>
              {f.busy
                ? "Saving…"
                : dialog === "submit"
                  ? "Confirm submission"
                  : "Save list"}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
