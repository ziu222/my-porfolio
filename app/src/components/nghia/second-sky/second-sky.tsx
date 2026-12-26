import { useEffect, useRef, useState } from "react";

import { ambient } from "@/lib/ambient";
import { reducedMotion } from "@/lib/motion";

import type { Film } from "./film";
import "./second-sky.css";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The closing film. It plays by the clock, never by the scrollbar: no fast-forward, no rewind.
 *
 * Reaching it holds the page still until every project name has landed. Scrolling up always lets the
 * visitor leave; the film waits where it was. Seen once, it never holds the page again, and the
 * extra scroll below the last frame returns the story to the lake. With motion off it is one still.
 */
export function SecondSky() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const [hint, setHint] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = section.current!, host = stage.current!, root = document.documentElement;
    const reduce = reducedMotion();
    let film: Film | null = null, gone = false;
    let ready = false, seen = reduce, finished = reduce, held = false, soundSet = false, soundOn = false;
    let lastY = window.scrollY, hintTimer = 0, touchY: number | null = null;

    const top = () => Math.round(el.getBoundingClientRect().top + window.scrollY);
    const show = (state: "play" | "rest" | null) => {
      if (state) root.dataset.film = state;
      else delete root.dataset.film;
      host.toggleAttribute("data-rest", state !== "play");
    };

    // where the visitor is decides everything: playing, waiting, or resting on the last frame
    const place = () => {
      const y = window.scrollY, t = top(), H = window.innerHeight, tail = el.offsetHeight - host.offsetHeight;
      const watching = ready && y >= t - H * 0.15 && y <= t + tail + H * 0.15;
      const covered = y >= t - H * 0.35 && y <= t + tail + H * 0.35;
      if (watching && !soundSet) {
        // the music was already playing, so the visitor has agreed to sound
        soundSet = true;
        soundOn = !reduce && ambient.isPlaying();
        film?.setSound(soundOn);
      }
      film?.play(watching);
      film?.setTail(tail > 0 ? clamp01((y - t) / tail) : 0);
      ambient.duck(watching && soundOn);
      setPlaying(watching && !finished);
      show(!ready || !covered ? null : finished || !watching ? "rest" : "play");
    };

    const nudge = () => {
      setHint(true);
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => setHint(false), 2600);
    };

    const onScroll = () => {
      const y = window.scrollY, t = top();
      if (ready && !seen) {
        // caught on the way down only: someone arriving from below is never pulled anywhere
        if (!held && lastY < t && y >= t) held = true;
        if (held && y < t - 1) { held = false; setHint(false); }
        if (held && y > t) window.scrollTo({ top: t, behavior: "instant" });
      }
      lastY = window.scrollY;
      place();
    };
    const elsewhere = (e: Event) => !!(e.target as Element | null)?.closest?.("[role='dialog'], input, textarea, [contenteditable]");
    const onWheel = (e: WheelEvent) => {
      if (!held || e.ctrlKey || e.deltaY <= 0 || elsewhere(e)) return;
      e.preventDefault();
      nudge();
    };
    const onTouchStart = (e: TouchEvent) => { touchY = e.touches[0]?.clientY ?? null; };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (!held || touchY === null || y === undefined || e.touches.length > 1 || elsewhere(e)) return;
      if (y < touchY - 4) {
        if (e.cancelable) e.preventDefault();
        nudge();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!held || elsewhere(e)) return;
      const space = e.key === " " && !e.shiftKey && !(e.target as Element).closest("button, a");
      if (!space && !["ArrowDown", "PageDown", "End"].includes(e.key)) return;
      e.preventDefault();
      nudge();
    };
    // tabbing on to the footer is a way out too
    const onFocus = (e: FocusEvent) => {
      if (held && el.compareDocumentPosition(e.target as Node) & Node.DOCUMENT_POSITION_FOLLOWING) { held = false; setHint(false); }
    };

    // a megabyte and a half of planets: fetched when the visitor is a couple of screens away
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      void import("./film").then(async ({ mountFilm }) => {
        if (gone) return;
        const made = await mountFilm(host, {
          reduce,
          onProgress: (v) => line.current?.style.setProperty("transform", `scaleX(${v.toFixed(4)})`),
          onFinish: (f) => {
            finished = f;
            if (f) { seen = true; held = false; setHint(false); }
            place();
          },
          onSound: (on) => { soundOn = on; place(); },
        });
        // the visitor may have switched motion while it was getting ready
        if (gone) { made.destroy(); return; }
        film = made;
        if (!film.supported) { el.hidden = true; return; }
        void film.ready.then(() => { if (!gone) { ready = true; place(); } });
      });
    }, { rootMargin: "200% 0px" });
    io.observe(el);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", place);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      gone = true;
      io.disconnect();
      window.clearTimeout(hintTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", place);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      show(null);
      ambient.duck(false);
      film?.destroy();
    };
  }, []);

  return (
    <section className="ng-film" ref={section} aria-label="The second sky, a short film">
      <div className="ng-film-stage">
        <div className="ng-film-host" ref={stage} />
        <div className="ng-film-line" data-on={playing ? "" : undefined} aria-hidden="true"><span ref={line} /></div>
        <p className="ng-film-hint" data-on={hint ? "" : undefined} role="status">{hint ? "The film is playing. Scroll up to leave." : ""}</p>
      </div>
    </section>
  );
}
