type Job = string | (() => Promise<unknown>);

/**
 * Fetches what the visitor will reach later, once the intro has handed over: one thing at a time, at low
 * priority, and only while the page is not being scrolled. Slow or metered connections are left alone.
 */
export function warmUp(jobs: Job[]) {
  const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  if (net?.saveData || /2g|3g/.test(net?.effectiveType ?? "")) return () => {};
  const life = new AbortController();
  let moved = performance.now();
  window.addEventListener("scroll", () => (moved = performance.now()), {
    passive: true,
    signal: life.signal,
  });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  void (async () => {
    while (!document.documentElement.hasAttribute("data-ready")) {
      if (life.signal.aborted) return;
      await wait(300);
    }
    await wait(1500);
    for (const job of jobs) {
      while (!life.signal.aborted && (document.hidden || performance.now() - moved < 400))
        await wait(200);
      if (life.signal.aborted) return;
      try {
        if (typeof job === "function") await job();
        else {
          const init = { priority: "low", signal: life.signal } as RequestInit;
          await (await fetch(job, init)).arrayBuffer();
        }
      } catch {
        // only a head start: whoever needs it asks again
      }
    }
  })();
  return () => life.abort();
}
