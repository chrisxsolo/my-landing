// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ClientSessionDashboard from "@/app/components/client-session-dashboard";
import { toClientSessionDTO } from "@/lib/clientSessions";
import { sessionRow } from "./fixtures";

const mocks = vi.hoisted(() => ({ router: { replace: vi.fn() }, getSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: mocks.getSession } } }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("clears a temporary load error after a successful return-to-tab refresh", async () => {
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "synthetic-token", user: { email: "ana@example.com" } } } });
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Temporary connection problem" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ sessions: [toClientSessionDTO(sessionRow())] }) });
  vi.stubGlobal("fetch", fetcher);
  render(<ClientSessionDashboard />);
  await screen.findByText("Temporary connection problem");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText("Temporary connection problem")).toBeNull());
  expect(screen.getByRole("heading", { name: /Hi Ana/ })).toBeTruthy();
});
