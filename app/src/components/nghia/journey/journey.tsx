import { Fragment, useEffect, useRef, type CSSProperties, type ReactNode } from "react";

import { reducedMotion } from "@/lib/motion";

import type { Ride } from "./ride";
import { contact, stops, type Stop } from "./stops";
import "./journey.css";

const NEAR = "150% 0px";
const all = [...stops, contact];

/** A title in single letters, warming toward the light of its world. */
function Letters({ text }: { text: string }) {
  const count = text.replaceAll(" ", "").length;
  let k = 0;
  return text.split(" ").map((word, i) => (
    <Fragment key={i}>
      {i > 0 ? " " : null}
      <span>
        {[...word].map((c, j) => (
          <b
            key={j}
            style={{ "--warm": `${Math.round(82 * (k++ / count) ** 1.3)}%` } as CSSProperties}
          >
            {c}
          </b>
        ))}
      </span>
    </Fragment>
  ));
}

function Lead({ text }: { text: string }) {
  let bright = false;
  return text.split(" ").map((w, i) => {
    if (w.startsWith("*")) bright = true;
    const word = w.replaceAll("*", "");
    const node = <span key={i}>{bright ? <em>{word}</em> : word} </span>;
    if (w.length > 1 && w.endsWith("*")) bright = false;
    return node;
  });
}

function Card({ stop, children }: { stop: Stop; children?: ReactNode }) {
  const end = stop === contact;
  const Title = end ? "h2" : "h3";
  return (
    <article
      className={end ? "ng-stop ng-stop--end" : "ng-stop"}
      style={{ "--s": stop.size, "--t": stop.tint } as CSSProperties}
    >
      {stop.role ? <span className="ng-stop-role">{stop.role}</span> : null}
      <Title aria-label={stop.name}>
        <span className="ng-stop-letters" aria-hidden="true">
          <Letters text={stop.name} />
        </span>
      </Title>
      <i className="ng-stop-beam" />
      <p>
        <Lead text={stop.text} />
      </p>
      {stop.facts ? (
        <div className="ng-facts">
          <svg aria-hidden="true">
            <path pathLength={1} strokeDasharray={1} />
          </svg>
          <ul>
            {stop.facts.map(([title, detail]) => (
              <li key={title}>
                <b>{title}</b>
                <small>{detail}</small>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {stop.repos ? (
        <div className="ng-repos">
          <svg viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden="true">
            <path d={`M${stop.repos.map(([, , y], i) => `${10 + i * 20} ${y}`).join("L")}`} />
          </svg>
          <ul aria-label="Projects from university">
            {stop.repos.map(([name, repo, y]) => (
              <li key={repo}>
                <a
                  style={{ "--y": y } as CSSProperties}
                  href={`https://github.com/${repo}`}
                  target="_blank"
                  rel="noreferrer"
                  title={`${name} on GitHub`}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {children}
    </article>
  );
}

/**
 * The road so far, flown by scrolling: a trail of light leaves Ho Chi Minh City, passes one world per
 * stop and comes down where the sun rises on a new one. That last view is the contact section, so
 * `children` are its buttons. The engine and its pictures load when the visitor is near; without
 * script, or if they fail to load, the stops read as a plain list.
 */
export function Journey({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current!;
    let ride: Ride | null = null,
      gone = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        void import("./ride")
          .then(({ mountRide }) => {
            if (!gone)
              ride = mountRide(el, { moods: all.map((s) => s.mood), reduce: reducedMotion() });
          })
          .catch(() => {
            if (!gone) el.dataset.static = "";
          });
      },
      { rootMargin: NEAR },
    );
    io.observe(el);
    return () => {
      gone = true;
      io.disconnect();
      ride?.destroy();
    };
  }, []);

  return (
    <section className="ng-ride" id="journey" ref={root} aria-labelledby="journey-title">
      <div className="ng-ride-stage">
        {all.map((s) => (
          <div
            className="ng-ride-mood"
            key={s.name}
            style={{ "--m": s.mood } as CSSProperties}
            aria-hidden="true"
          />
        ))}
        <canvas aria-hidden="true" />
        <div className="ng-ride-in">
          <h2 className="ng-ride-head" id="journey-title">
            The journey so far
          </h2>
          {stops.map((s) => (
            <Card key={s.name} stop={s} />
          ))}
          <Card stop={contact}>
            <div className="ng-stop-go">{children}</div>
          </Card>
          <ol className="ng-ride-plan" aria-label="Stops">
            {[...stops, { name: "Contact", tab: undefined }].map((s, i) => (
              <li key={s.name}>
                <button type="button" data-i={i} aria-label={s.name}>
                  {s.tab ?? s.name}
                </button>
                {i < stops.length ? (
                  <i>
                    <b />
                  </i>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
      {/* where #contact leads: the last screen of the ride */}
      <div className="ng-ride-end" id="contact" />
    </section>
  );
}
