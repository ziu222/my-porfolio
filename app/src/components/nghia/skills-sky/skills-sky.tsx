import { asset } from "@/lib/asset";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { reducedMotion } from "@/lib/motion";

import type { Sky } from "./sky";
import "./skills-sky.css";

export type SkillGroup = { id: string; title: string; items: { name: string }[] };
type SkillProject = { id: string; short: string; stack: string[] };

// Stack entries name frameworks, not their languages; these carry the language over honestly.
const IMPLIED: Record<string, string[]> = {
  Java: ["Spring Boot"],
  Python: ["FastAPI"],
  JavaScript: ["React"],
};
const usedIn = (tech: string, projects: SkillProject[]) =>
  projects.filter((p) => p.stack.includes(tech) || IMPLIED[tech]?.some((s) => p.stack.includes(s)));

/** How many planets open under a row before the rest wait behind a button. */
const SHOWN = 8;

/** The sky itself, fetched when the visitor is about a screen away. The heading lies over it. */
export function SkillsSky({ head }: { head: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stage.current!,
      title = heading.current!;
    let sky: Sky | null = null,
      gone = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        void import("./sky")
          .then(async ({ loadSky, mountSky }) => {
            const data = await loadSky();
            if (!gone) sky = mountSky(el, { data, head: title, reduce: reducedMotion() });
          })
          .catch(() => {
            if (!gone) el.hidden = true;
          }); // the list below still says it all
      },
      { rootMargin: "120% 0px" },
    );
    io.observe(el);
    return () => {
      gone = true;
      io.disconnect();
      sky?.destroy();
    };
  }, []);

  return (
    <>
      <div className="ng-head" data-reveal ref={heading}>
        {head}
      </div>
      <div className="ng-sky" ref={stage} role="group" aria-label="Map of the night sky">
        <canvas aria-hidden="true" />
      </div>
    </>
  );
}

/** Every technology as a star, brighter the more projects use it. Picking one opens its projects under the row. */
export function SkillShelf({
  groups,
  projects,
  tech,
  onTech,
}: {
  groups: SkillGroup[];
  projects: SkillProject[];
  tech: string | null;
  onTech: (name: string | null) => void;
}) {
  const id = useId();
  // the last answer stays in its row while the row folds away
  const [last, setLast] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const most = Math.max(
    1,
    ...groups.flatMap((g) => g.items.map((t) => usedIn(t.name, projects).length)),
  );

  useEffect(() => {
    if (!tech) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onTech(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tech, onTech]);

  const pick = (name: string) => {
    setLast(name);
    setAll(false);
    onTech(tech === name ? null : name);
  };

  return (
    <div className="ng-shelf" data-picked={tech ? "" : undefined}>
      {groups.map((g, gi) => {
        const mine = g.items.some((t) => t.name === tech);
        const answer = g.items.find((t) => t.name === (mine ? tech : last))?.name;
        const found = answer ? usedIn(answer, projects) : [];
        const items = g.items
          .map((t) => ({ name: t.name, n: usedIn(t.name, projects).length }))
          .sort((a, b) => b.n - a.n);
        return (
          <div className="ng-shelf-row" key={g.id} data-open={mine ? "" : undefined}>
            <h3>{g.title}</h3>
            <div>
              <ul className="ng-shelf-words">
                {items.map(({ name, n }, i) => (
                  <li key={name}>
                    <button
                      type="button"
                      className="ng-word"
                      data-idle={n ? undefined : ""}
                      aria-expanded={tech === name}
                      aria-controls={`${id}-${g.id}`}
                      aria-label={`${name}, ${n ? `${n} project${n > 1 ? "s" : ""}` : "no project here"}`}
                      style={
                        {
                          "--m": (n ? 0.42 + 0.58 * Math.sqrt(n / most) : 0.2).toFixed(2),
                          "--w": `${-((gi * 7 + i) * 1.7) % 6}s`,
                        } as CSSProperties
                      }
                      onClick={() => pick(name)}
                    >
                      <svg viewBox="-12 -12 24 24" aria-hidden="true">
                        <path d="M0-12Q.9-.9 12 0 .9.9 0 12-.9.9-12 0-.9-.9 0-12Z" />
                      </svg>
                      <span>{name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="ng-fold" id={`${id}-${g.id}`}>
                <div>
                  {found.length ? (
                    <ul className="ng-found" key={answer} aria-label={`Projects using ${answer}`}>
                      {(all ? found : found.slice(0, SHOWN)).map((p, i) => (
                        <li key={p.id} style={{ "--i": i } as CSSProperties}>
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent("ng:open-project", { detail: p.id }),
                              )
                            }
                          >
                            <span>
                              <img src={asset("planets", `${p.id}.webp`)} alt="" loading="lazy" />
                            </span>
                            {p.short}
                          </button>
                        </li>
                      ))}
                      {!all && found.length > SHOWN ? (
                        <li>
                          <button
                            type="button"
                            className="ng-found-rest"
                            onClick={() => setAll(true)}
                          >
                            and {found.length - SHOWN} more
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : answer ? (
                    <p className="ng-found-none">
                      Part of the toolkit, not tied to one project here.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
