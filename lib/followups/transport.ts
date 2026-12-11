import { getValidTokens } from "../gmailTokens";
import type { EmailContext } from "../invoices/emailSend";
/** An absent Gmail message ID or a server timeout is not a confirmed delivery. */
export function followupTransport(context: EmailContext): EmailContext {
  const send = context.gmail?.fetch ?? fetch;
  return { ...context, gmail: {
    tokens: context.gmail?.tokens ?? getValidTokens,
    fetch: async (input, init) => {
      const response = await send(input, { ...init, signal: AbortSignal.timeout(30_000) });
      if (response.status >= 500 || response.status === 408) throw new Error("Gmail delivery was not confirmed.");
      if (response.ok) {
        const body = await response.clone().json() as { id?: unknown };
        if (typeof body.id !== "string" || !body.id) throw new Error("Gmail returned no message identifier.");
      }
      return response;
    },
  } };
}
