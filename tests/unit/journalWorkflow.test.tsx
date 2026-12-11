// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ActionBar from "@/app/admin/content-engine/[id]/ActionBar";
import type { EngineItem } from "@/app/admin/content-engine/engineTypes";

it("prevents both bulk actions while a reviewed item has unsaved edits", () => {
  const items = [
    { status: "approved", id: "a" },
    { status: "draft", id: "b" },
  ] as EngineItem[];
  render(<ActionBar items={items} marketingPermission onChanged={vi.fn()} unsaved />);
  for (const button of screen.getAllByRole("button")) expect((button as HTMLButtonElement).disabled).toBe(true);
});
it("only proposes an edit after an explicit insert", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ posts: [], guides: [] }));
  const { JournalAssistant } = await import("@/app/admin/BlogIntelligence");
  const edit = vi.fn();
  render(
    <JournalAssistant
      story={{ title: "Stanford graduation", slug: "grad", body: "Morning at Stanford." }}
      onBody={edit}
    />,
  );
  fireEvent.click(screen.getByText("Mobile"));
  expect(edit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Insert link"));
  expect(edit).toHaveBeenCalledWith("Morning at [Stanford](/grads/stanford).");
  vi.unstubAllGlobals();
});
