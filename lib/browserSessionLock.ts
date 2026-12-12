import { navigatorLock, NavigatorLockAcquireTimeoutError } from "@supabase/supabase-js";

// Supabase's background refresh uses a zero timeout to skip a busy session.
// Firefox surfaces a rejected Web Locks callback as a page error even though
// Auth catches the rejection. Signal contention after request() resolves.
// Keep the SDK's waiting, timeout and recovery behavior for foreground calls.
export const browserSessionLock: typeof navigatorLock = async (name, timeout, run) => {
  if (timeout !== 0) return navigatorLock(name, timeout, run);
  const result = await navigator.locks.request(name, { mode: "exclusive", ifAvailable: true },
    async lock => lock ? { value: await run() } : null);
  if (!result) throw new NavigatorLockAcquireTimeoutError("Session refresh already in progress");
  return result.value;
};
