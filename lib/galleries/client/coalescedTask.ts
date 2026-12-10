/** Combine bursts into one in-flight task and at most one pending refresh. */
export function coalescedTask(task: () => Promise<void>) {
  let running: Promise<void> | null = null;
  let pending = false;
  return () => {
    pending = true;
    if (running) return running;
    running = (async () => {
      try {
        do {
          pending = false;
          await task();
        } while (pending);
      } finally {
        running = null;
      }
    })();
    return running;
  };
}
