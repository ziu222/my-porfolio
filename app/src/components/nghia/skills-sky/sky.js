/**
 * The night sky over the skills section. Every star, line and figure sits at its catalogue position.
 * Far out, the camera looks down the pole of the ecliptic: the path of the Sun is a circle with the
 * zodiac around it. Close in, it is a lens on one constellation. One 2D canvas; names and controls are DOM.
 *
 * Star positions, colours and the Milky Way outline: d3-celestial (BSD 3-Clause, Olaf Frohn).
 * Figures: Johan Meuris for Stellarium (Free Art License 1.3), recoloured. Lines: Stellarium (CC BY-SA).
 */
import { asset } from "../../../lib/asset";

const TAU = Math.PI * 2;
const ss = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (i) => {
  const s = Math.sin(i * 91.7 + 3.1) * 43758.5;
  return s - Math.floor(s);
};
const fit = (c, most) => {
  const d = Math.min(window.devicePixelRatio || 1, most),
    w = c.clientWidth,
    h = c.clientHeight;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  const x = c.getContext("2d");
  x.setTransform(d, 0, 0, d, 0, 0);
  return [x, w, h];
};

export async function loadSky() {
  const res = await fetch(asset("sky", "sky.json"));
  if (!res.ok) throw new Error(`sky data: ${res.status}`);
  return res.json();
}

export function mountSky(stage, { data, head, reduce: still }) {
  const $ = (q, el = stage) => el.querySelector(q),
    $$ = (q) => [...stage.querySelectorAll(q)];
  const ends = new AbortController(),
    listen = (el, type, fn, o) => el.addEventListener(type, fn, { ...o, signal: ends.signal });
  let raf = 0,
    seen = false,
    met = false,
    gone = false,
    beat = 0;
  // draws only while on screen; with motion off, only when something changed
  function tick(now) {
    raf = 0;
    if (gone) return;
    const gap = now - beat;
    beat = now;
    // drifting on its own the sky moves under a pixel a frame: every other frame is enough
    if (still || busy(now) || now - last > 30) drawStars(now, gap);
    if (!still && seen) kick();
  }
  function kick() {
    if (!raf && !gone && seen && met) raf = requestAnimationFrame(tick);
  }

  // The Milky Way lies on its own layer under the stars. It is drawn small and rarely; the compositor turns and scales it.
  const back = document.createElement("div");
  back.className = "ng-sky-back";
  back.setAttribute("aria-hidden", "true");
  const sc = $("canvas"),
    CON = data.c,
    bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const RAW = new Int16Array(bytes(data.stars).buffer),
    STAR_N = RAW.length / 4,
    SV = new Float32Array(STAR_N * 3),
    MW = bytes(data.mw);
  for (let i = 0; i < STAR_N; i++) {
    const a = (RAW[i * 4] / 180) * (Math.PI / 180),
      d = (RAW[i * 4 + 1] / 180) * (Math.PI / 180);
    SV[i * 3] = Math.cos(d) * Math.cos(a);
    SV[i * 3 + 1] = Math.cos(d) * Math.sin(a);
    SV[i * 3 + 2] = Math.sin(d);
  }
  const vec = (i) => [SV[i * 3], SV[i * 3 + 1], SV[i * 3 + 2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    unit = (a) => {
      const n = Math.hypot(...a) || 1;
      return a.map((v) => v / n);
    },
    cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  const TINT = ["214,220,255", "250,244,246", "255,226,196", "255,178,146"],
    tint = (i) => {
      const b = RAW[i * 4 + 3];
      return b < -5 ? 0 : b < 70 ? 1 : b < 125 ? 2 : 3;
    };
  const glow = TINT.map((c) => {
    const k = document.createElement("canvas");
    k.width = k.height = 128;
    const x = k.getContext("2d"),
      g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    [
      [0, 1],
      [0.05, 0.9],
      [0.12, 0.38],
      [0.3, 0.11],
      [0.6, 0.025],
      [1, 0],
    ].forEach(([o, a]) => g.addColorStop(o, `rgba(${c},${a})`));
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return k;
  });
  function basis(f) {
    const r = unit(cross(f, [0, 0, 1]));
    return [r, cross(r, f), f];
  }
  function plane(R, v) {
    const z = dot(R[2], v),
      k = 2 / Math.max(0.02, 1 + z);
    return [dot(R[0], v) * k, -dot(R[1], v) * k, z];
  }
  function affine(a, P) {
    const [[x0, y0], [x1, y1], [x2, y2]] = a,
      D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0),
      f = (k) => {
        const p = P[1][k] - P[0][k],
          q = P[2][k] - P[0][k],
          A = (p * (y2 - y0) - q * (y1 - y0)) / D,
          C = (q * (x1 - x0) - p * (x2 - x0)) / D;
        return [A, C, P[0][k] - A * x0 - C * y0];
      },
      u = f(0),
      v = f(1);
    return [u[0], v[0], u[1], v[1], u[2], v[2]];
  }
  const toQ = (R) => {
    const [[a, b, c], [d, e, f], [g, h, i]] = [R[0], R[1], R[2].map((v) => -v)],
      t = a + e + i;
    let q;
    if (t > 0) {
      const s = Math.sqrt(t + 1) * 2;
      q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4];
    } else if (a > e && a > i) {
      const s = Math.sqrt(1 + a - e - i) * 2;
      q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s];
    } else if (e > i) {
      const s = Math.sqrt(1 + e - a - i) * 2;
      q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s];
    } else {
      const s = Math.sqrt(1 + i - a - e) * 2;
      q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
    }
    return q;
  };
  const toR = ([x, y, z, w]) => [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (y * w - x * z), -2 * (y * z + x * w), 2 * (x * x + y * y) - 1],
  ];
  const slerp = (a, b, t) => {
    let d = a.reduce((s, v, i) => s + v * b[i], 0);
    const g = d < 0 ? -1 : 1;
    d = Math.min(1, d * g);
    const o = Math.acos(d),
      s = Math.sin(o);
    const p = s < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / s,
      q = (s < 1e-4 ? t : Math.sin(t * o) / s) * g;
    return a.map((v, i) => v * p + b[i] * q);
  };
  // each constellation: its middle, how wide it is, and which way is up
  for (const c of CON) {
    c.ids = [...new Set(c.lines.flat())];
    c.glow = 0;
    c.hov = 0;
    c.len = c.lines.reduce((s, l) => s + l.length - 1, 0);
    const all = [...c.ids, ...(c.a || []).map((p) => p[2])].map(vec);
    c.f = unit(all.reduce((s, v) => s.map((q, k) => q + v[k]), [0, 0, 0]));
    c.roll = 0;
    let up = (B) => B,
      box = () => c.ids.map((i) => plane(c.R, vec(i)));
    if (c.a) {
      // the lens rolls so the figure stands upright; then measure the drawing itself, not only the stars
      const T0 = affine(
          c.a,
          c.a.map((p) => plane(basis(c.f), vec(p[2]))),
        ),
        s = c.size;
      c.roll = c.id === "Ori" ? 0 : Math.atan2(-T0[2], T0[3]);
      up = (B) => {
        const C = Math.cos(c.roll),
          Z = Math.sin(c.roll);
        return [
          B[0].map((v, k) => v * C - B[1][k] * Z),
          B[0].map((v, k) => v * Z + B[1][k] * C),
          B[2],
        ];
      };
      box = () => {
        const T = affine(
          c.a,
          c.a.map((p) => plane(c.R, vec(p[2]))),
        );
        return [
          ...[
            [0.06, 0.06],
            [0.94, 0.06],
            [0.06, 0.94],
            [0.94, 0.94],
          ].map(([u, v]) => [
            T[0] * u * s + T[2] * v * s + T[4],
            T[1] * u * s + T[3] * v * s + T[5],
          ]),
          ...c.ids.map((i) => plane(c.R, vec(i))),
        ];
      };
    }
    c.R = up(basis(c.f));
    let X = [],
      Y = [];
    const span = () => {
      const b = box();
      X = b.map((q) => q[0]);
      Y = b.map((q) => q[1]);
    };
    span();
    const cx = (Math.min(...X) + Math.max(...X)) / 2,
      cy = (Math.min(...Y) + Math.max(...Y)) / 2,
      d2 = (cx * cx + cy * cy) / 4,
      z = (1 - d2) / (1 + d2),
      k = (1 + z) / 2;
    c.f = unit([0, 1, 2].map((q) => c.R[0][q] * cx * k - c.R[1][q] * cy * k + c.R[2][q] * z));
    c.R = up(basis(c.f));
    span();
    c.w = Math.max(0.24, Math.max(...X) - Math.min(...X));
    c.h = Math.max(0.2, Math.max(...Y) - Math.min(...Y));
  }
  const need = (c) => {
    if (c.a && !c.asked) {
      // decoded away from the main thread, so a figure's first frame costs nothing
      c.asked = true;
      const img = new Image();
      img.src = asset("sky", `${c.id}.webp`);
      img
        .decode()
        .then(() => createImageBitmap(img).catch(() => img))
        .then((ready) => {
          c.img = ready;
          kick();
        })
        .catch(() => {});
    }
  };
  // the tour takes the famous ones, always hopping to the nearest not yet seen
  const TOUR = (() => {
    const left = CON.map((c, i) => i).filter((i) => CON[i].z || CON[i].b),
      out = [CON.findIndex((c) => c.id === "Ori")];
    left.splice(left.indexOf(out[0]), 1);
    while (left.length) {
      const f = CON[out.at(-1)].f;
      let b = 0;
      left.forEach((i, k) => {
        if (dot(f, CON[i].f) > dot(f, CON[left[b]].f)) b = k;
      });
      out.push(left.splice(b, 1)[0]);
    }
    return out;
  })();
  const nextUp = () => {
    const k = TOUR.indexOf(now3);
    if (k >= 0) return TOUR[(k + 1) % TOUR.length];
    return TOUR.reduce((b, i) => (dot(CON[i].f, CON[now3].f) > dot(CON[b].f, CON[now3].f) ? i : b));
  };
  stage.insertAdjacentHTML(
    "beforeend",
    `<div class="ng-sky-signs" role="group" aria-label="Zodiac constellations">${CON.map((c, i) => (c.z ? `<button type="button" class="ng-sky-sign" data-sky="${i}">${c.name}</button>` : "")).join("")}</div><div class="ng-sky-side"><div class="ng-sky-skyname"><h3></h3><p></p></div><div class="ng-sky-helm"><label class="ng-sky-fly"><span class="ng-sky-sr">Fly to a constellation</span><select><option value="">Fly to…</option>${[
      ["Zodiac", CON.filter((c) => c.z)],
      [
        "Other constellations",
        CON.filter((c) => !c.z).sort((a, b) => a.name.localeCompare(b.name)),
      ],
    ]
      .map(
        ([n, L]) =>
          `<optgroup label="${n}">${L.map((c) => `<option value="${CON.indexOf(c)}">${c.name}</option>`).join("")}</optgroup>`,
      )
      .join(
        "",
      )}</select></label><button type="button" class="ng-sky-wide" hidden>Back to the map</button><button type="button" class="ng-sky-hush"></button></div></div>`,
  );
  const signs = $(".ng-sky-signs"),
    SIGN = new Map($$(".ng-sky-sign").map((b) => [+b.dataset.sky, b]));
  /* One camera, two distances. zoom 0: far out over the pole of the ecliptic, where the path of the Sun is a perfect circle and the zodiac stands round it. zoom 1: the lens on one constellation. */
  let near = 0,
    now3 = TOUR[0],
    cam = { R: CON[now3].R, F: 0 },
    trip = null,
    arrived = -1e9,
    hold = still,
    grab = null,
    roam = 0,
    zoom = 0,
    fly = null,
    spin = 0.6,
    over = -1,
    last = 0,
    mwC = back.appendChild(document.createElement("canvas")),
    mwKey = "",
    dawn = 0,
    S3 = null,
    spare = null,
    auto = 0,
    autoAt = 0,
    aimT = 0,
    turnV = 1,
    slow = 16,
    sharp = 1.5,
    wasKey = false,
    dragged = 0,
    named = "";
  const AUTO = 4600,
    current = () => (over >= 0 ? over : TOUR[auto]);
  const HOLD = 9500,
    zoomOf = (c) => {
      const { W, H, tall } = S3;
      return Math.min((W * (tall ? 0.88 : 0.56)) / c.w, (H * (tall ? 0.6 : 0.86)) / c.h, H * 2.2);
    },
    wrap = (a) => a - TAU * Math.round(a / TAU),
    TILT = 23.44 * (Math.PI / 180);
  const wheel = () => {
    const C = Math.cos(spin),
      Q = Math.sin(spin),
      a = [1, 0, 0],
      b = [0, Math.cos(TILT), Math.sin(TILT)],
      f = [0, -Math.sin(TILT), Math.cos(TILT)],
      r = a.map((v, i) => v * C + b[i] * Q);
    return [r, cross(r, f), f];
  };
  function hushed(v) {
    hold = v;
    const b = $(".ng-sky-hush");
    b.textContent = v ? "Play" : "Pause";
  }
  function label() {
    const map = (!zoom && !fly) || fly?.dir < 0,
      c = CON[map ? current() : now3],
      box = $(".ng-sky-skyname");
    box.setAttribute("aria-live", map && !wasKey ? "off" : "polite");
    $(".ng-sky-wide").hidden = map;
    box.classList.remove("is-off");
    if (named !== c.id) {
      named = c.id;
      $("h3", box).textContent = c.name;
      $("p", box).textContent = c.say + "." + (c.star ? ` Its brightest star is ${c.star}.` : "");
      if (map && !still)
        box.animate([{ opacity: 0.15 }, { opacity: 1 }], {
          duration: over >= 0 ? 170 : 600,
          easing: "ease-out",
        });
    }
    $(".ng-sky-fly select").value = map ? "" : now3;
    if (map) mark();
    else if (wasKey) {
      wasKey = false;
      $(".ng-sky-wide").focus({ preventScroll: true });
    }
  }
  function mark() {
    const s = current();
    signs.classList.toggle("is-lit", over >= 0);
    SIGN.forEach((b, i) => b.classList.toggle("is-on", i === s));
    stage.style.cursor = over >= 0 ? "pointer" : "";
  }
  function point(i) {
    // settle on a constellation; passing over a neighbour on the way does not count
    clearTimeout(aimT);
    if (i === over) return;
    const set = () => {
      if (zoom || fly || grab || gone) return;
      if (i < 0 && over >= 0) {
        const k = TOUR.indexOf(over);
        if (k >= 0) auto = k;
        autoAt = performance.now();
      }
      over = i;
      if (i >= 0) need(CON[i]);
      label();
      kick();
    };
    if (over < 0) set();
    else aimT = setTimeout(set, i < 0 ? 160 : 70);
  }
  function goSky(i) {
    if (fly) return;
    roam = 0;
    const t = performance.now(),
      home = zoom === 0;
    now3 = i;
    need(CON[i]);
    if (home) CON[i].glow = CON[i].hov;
    clearTimeout(aimT);
    over = -1;
    stage.style.cursor = "";
    if (document.activeElement?.matches(".ng-sky-sign:focus-visible")) wasKey = true;
    if (still) {
      zoom = 1;
      cam = { R: CON[i].R, F: zoomOf(CON[i]) };
      arrived = t;
      trip = null;
      label();
      return kick();
    }
    $(".ng-sky-skyname").classList.add("is-off");
    const far = Math.acos(Math.min(1, dot(cam.R[2], CON[i].f)));
    if (home) arrived = t;
    if (home) fly = { dir: 1, t, d: 3000, named: false };
    else
      trip = { a: toQ(cam.R), b: toQ(CON[i].R), F: cam.F, t, d: 1700 + far * 1150, named: false };
    kick();
  }
  function goMap() {
    if (fly || !zoom) return;
    roam = 0;
    trip = null;
    auto = Math.max(0, TOUR.indexOf(now3));
    autoAt = performance.now() + 2400;
    if (still) {
      zoom = 0;
      label();
      return kick();
    }
    $(".ng-sky-skyname").classList.add("is-off");
    fly = { dir: -1, t: performance.now(), d: 2400, named: false };
    kick();
  }
  function measureStars() {
    const W = stage.clientWidth,
      H = stage.clientHeight;
    if (S3 && S3.W === W && S3.H === H) return;
    S3 = { W, H, tall: window.innerWidth <= 820 };
    S3.cx = S3.tall ? W / 2 : W * 0.662;
    S3.cy = S3.tall ? H * 0.37 : H * 0.49;
    S3.mx = S3.tall ? W / 2 : W * 0.662;
    S3.my = S3.tall ? H * 0.355 : H * 0.5;
    S3.F0 = S3.tall ? Math.min(W * 0.163, H * 0.115) : Math.min(H * 0.163, W * 0.103);
    S3.oy = -sc.offsetTop;
    S3.CH = sc.offsetHeight;
    S3.cy += S3.oy;
    S3.my += S3.oy;
    const left = Math.max(24, W / 2 - 590),
      wide = Math.min(370, W * 0.285),
      top = head.offsetTop + head.offsetHeight - stage.offsetTop + 18,
      foot = $(".ng-sky-side").offsetTop - 14;
    S3.glass = S3.tall
      ? { x: S3.mx, y: S3.my, w: S3.F0 * 2.5, h: S3.F0 * 2.5 }
      : { x: left + wide / 2, y: (top + foot) / 2 + S3.oy, w: wide, h: Math.min(400, foot - top) };
    if (!trip) cam.F = zoomOf(CON[now3]);
    mwKey = "";
  }
  const FLAT = (() => {
    const s = spin;
    spin = 0;
    const R = wheel();
    spin = s;
    return CON.map((c) => {
      const f = plane(R, c.f);
      return f[2] < -0.8
        ? null
        : {
            f,
            seg: c.lines.flatMap((l) =>
              l
                .slice(1)
                .map((j, k) => [
                  ...plane(R, vec(l[k])).slice(0, 2),
                  ...plane(R, vec(j)).slice(0, 2),
                ]),
            ),
          };
    });
  })();
  function hit(e) {
    // measured on the ring at rest, so only the pointer has to be turned
    const o = sc.getBoundingClientRect(),
      X = (e.clientX - o.left - S3.mx) / S3.F0,
      Y = (e.clientY - o.top - S3.my) / S3.F0,
      C = Math.cos(spin),
      Q = Math.sin(spin),
      A = C * X - Q * Y,
      D = Q * X + C * Y,
      px = 1 / S3.F0;
    if (S3.tall && Math.hypot(X, Y) < 1.15) return current();
    let b = -1,
      bd = 34 * px;
    FLAT.forEach((c, i) => {
      if (!c) return;
      let d = Math.hypot(c.f[0] - A, c.f[1] - D) * 0.75;
      for (const [x1, y1, x2, y2] of c.seg) {
        const vx = x2 - x1,
          vy = y2 - y1,
          t = Math.max(0, Math.min(1, ((A - x1) * vx + (D - y1) * vy) / (vx * vx + vy * vy || 1)));
        d = Math.min(d, Math.hypot(x1 + vx * t - A, y1 + vy * t - D));
      }
      if (i === over) d -= 11 * px;
      if (d < bd) {
        bd = d;
        b = i;
      }
    });
    return b;
  }
  listen(stage, "pointerdown", (e) => {
    if (e.target.closest("button:not(.ng-sky-sign),.ng-sky-helm") || e.button || fly) return;
    clearTimeout(aimT);
    grab = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      far: 0,
      sign: !!e.target.closest(".ng-sky-sign"),
    };
  });
  listen(stage, "pointerleave", () => {
    if (!zoom && !fly) point(-1);
  });
  listen(stage, "pointermove", (e) => {
    if (zoom || fly || grab || e.pointerType === "touch") return;
    const b = e.target.closest(".ng-sky-sign");
    point(b ? +b.dataset.sky : e.target.closest(".ng-sky-helm") ? -1 : hit(e));
  });
  listen(signs, "focusin", (e) => {
    if (e.target.matches(":focus-visible")) {
      wasKey = true;
      point(+e.target.dataset.sky);
    }
  });
  listen(signs, "focusout", () => {
    if (!fly && !zoom) {
      wasKey = false;
      point(-1);
    }
  });
  listen(signs, "click", (e) => {
    const b = e.target.closest(".ng-sky-sign");
    if (b && performance.now() - dragged > 80) goSky(+b.dataset.sky);
  });
  listen(window, "pointermove", (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const dx = e.clientX - grab.x,
      dy = e.clientY - grab.y;
    grab.far += Math.abs(dx) + Math.abs(dy);
    grab.x = e.clientX;
    grab.y = e.clientY;
    if (grab.far < 6) return;
    stage.classList.add("is-held");
    if (!zoom) {
      const o = sc.getBoundingClientRect(),
        X = grab.x - o.left - S3.mx,
        Y = grab.y - o.top - S3.my;
      spin -= wrap(Math.atan2(Y, X) - Math.atan2(Y - dy, X - dx)) * (Math.hypot(X, Y) < 40 ? 0 : 1);
      if (over >= 0) {
        over = -1;
        label();
      }
      dragged = roam = performance.now();
      return kick();
    }
    trip = null;
    $(".ng-sky-skyname").classList.add("is-off");
    const turn = (a, b, t) => [
      a.map((v, i) => v * Math.cos(t) + b[i] * Math.sin(t)),
      b.map((v, i) => v * Math.cos(t) - a[i] * Math.sin(t)),
    ];
    let [r, u, f] = cam.R;
    [f, r] = turn(f, r, -dx / cam.F);
    [f, u] = turn(f, u, dy / cam.F);
    f = unit(f);
    r = unit(cross(f, u));
    cam.R = [r, cross(r, f), f];
    arrived = performance.now();
    kick();
  });
  const letGo = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const g = grab;
    grab = null;
    stage.classList.remove("is-held");
    if (e.type === "pointercancel" && g.far < 6) return;
    if (!zoom) {
      if (g.far < 6 && !g.sign) {
        const h = hit(e);
        if (h >= 0) goSky(h);
      }
      return;
    }
    const o = sc.getBoundingClientRect(),
      p = g.far < 6 ? [e.clientX - o.left, e.clientY - o.top] : [S3.cx, S3.cy];
    let best = -1,
      bd = 1e9;
    CON.forEach((c, i) => {
      const q = plane(cam.R, c.f),
        d = Math.hypot(q[0] * cam.F + S3.cx - p[0], q[1] * cam.F + S3.cy - p[1]);
      if (q[2] > 0 && d < bd) {
        bd = d;
        best = i;
      }
    });
    if (g.far >= 6) {
      roam = performance.now();
      near = best < 0 ? now3 : best;
    } else if (best >= 0 && bd < (Math.max(CON[best].w, CON[best].h) * cam.F) / 2) goSky(best);
  };
  listen(window, "pointerup", letGo);
  listen(window, "pointercancel", letGo);

  listen($(".ng-sky-fly select"), "change", (e) => {
    if (e.target.value !== "") goSky(+e.target.value);
  });
  listen($(".ng-sky-wide"), "click", goMap);
  listen($(".ng-sky-hush"), "click", () => {
    hushed(!hold);
    if (!hold && zoom) goSky(nextUp());
    else kick();
  });
  hushed(hold);
  // the real outline of the Milky Way, sampled through either lens at a fraction of the size; scaling it up is the blur
  function dust(D, n, lon, lat, gain) {
    const px = ((Math.PI - lon) / TAU) * 512 - 0.5,
      py = (0.5 - lat / Math.PI) * 256 - 0.5,
      x0 = Math.floor(px),
      y0 = Math.max(0, Math.min(254, Math.floor(py))),
      fx = px - x0,
      fy = Math.max(0, Math.min(1, py - y0)),
      A = y0 * 512,
      B = A + 512,
      l = x0 & 511,
      m = (x0 + 1) & 511;
    const v =
        ((MW[A + l] * (1 - fx) + MW[A + m] * fx) * (1 - fy) +
          (MW[B + l] * (1 - fx) + MW[B + m] * fx) * fy) /
        255,
      t = Math.min(1, v * 1.9);
    D[n] = 104 + 151 * t;
    D[n + 1] = 40 + 118 * t * t;
    D[n + 2] = 112 + 44 * t;
    D[n + 3] = 255 * Math.min(0.78, v * gain);
  }
  function milky(R, F, cx, cy, W, H, q) {
    const w = Math.ceil(W / q),
      h = Math.ceil(H / q),
      key =
        R.flat()
          .map((v) => v.toFixed(4))
          .join() + [F, cx, cy, q].map((v) => v.toFixed(1));
    if (key === mwKey) return;
    mwKey = key;
    if (mwC.width !== w || mwC.height !== h) {
      mwC.width = w;
      mwC.height = h;
      spare = null;
    }
    const x = mwC.getContext("2d"),
      im = (spare ||= x.createImageData(w, h)),
      D = im.data,
      [r, u, f] = R;
    for (let j = 0, n = 0; j < h; j++)
      for (let i = 0; i < w; i++, n += 4) {
        const X = (i * q - cx) / F,
          Y = -(j * q - cy) / F,
          s = (X * X + Y * Y) / 4,
          z = (1 - s) / (1 + s),
          k = (1 + z) / 2,
          a = X * k,
          b = Y * k;
        dust(
          D,
          n,
          Math.atan2(r[1] * a + u[1] * b + f[1] * z, r[0] * a + u[0] * b + f[0] * z),
          Math.asin(Math.max(-1, Math.min(1, r[2] * a + u[2] * b + f[2] * z))),
          1.35,
        );
      }
    x.putImageData(im, 0, 0);
  }
  // Seen from the pole, turning the sky turns the picture and zooming scales it: one drawing, kept, does for both.
  let disc = null;
  function milkyDisc(cx, cy, W, H) {
    const rad = Math.ceil(Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) / 6) * 6;
    if (disc?.rad === rad && disc.F === S3.F0) return disc;
    const turned = spin,
      kept = mwC;
    spin = 0;
    mwC = disc?.c || back.appendChild(document.createElement("canvas"));
    mwKey = "";
    spare = null;
    milky(wheel(), S3.F0, rad, rad, rad * 2, rad * 2, 6);
    disc = { c: mwC, rad, F: S3.F0 };
    spin = turned;
    mwC = kept;
    mwKey = "";
    spare = null;
    return disc;
  }
  // anything faster than the slow drift
  const busy = (now) =>
    fly ||
    trip ||
    grab ||
    over >= 0 ||
    now - arrived < 2400 ||
    now - dawn < 3600 ||
    now - eyeAt < 500;
  const vec0 = (a) => [Math.cos(a), Math.sin(a) * Math.cos(TILT), Math.sin(a) * Math.sin(TILT)];
  {
    const Z = CON.filter((c) => c.z);
    Z.forEach((c) => {
      c.ang = Math.atan2(c.f[1] * Math.cos(TILT) + c.f[2] * Math.sin(TILT), c.f[0]);
    });
    Z.sort((a, b) => a.ang - b.ang);
    for (let n = 0; n < 60; n++)
      Z.forEach((c, i) => {
        const d = Z[(i + 1) % 12],
          g = (d.ang - c.ang + TAU * 2) % TAU,
          w = 0.0265 * (c.name.length + d.name.length) + 0.06;
        if (g < w) {
          c.ang -= (w - g) / 2;
          d.ang += (w - g) / 2;
        }
      });
  }
  function drawWheel(x, now, k, R, F, cx, cy) {
    // the Sun's path, and twelve names written along it
    const { tall } = S3,
      ring = 2 * F;
    x.globalCompositeOperation = "source-over";
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, ring);
    g.addColorStop(0, `rgba(7,6,12,${tall ? 0.85 : 0.5})`);
    g.addColorStop(0.45, `rgba(7,6,12,${tall ? 0.6 : 0.3})`);
    g.addColorStop(0.8, "rgba(7,6,12,0)");
    x.globalAlpha = k;
    x.fillStyle = g;
    x.fillRect(cx - ring, cy - ring, ring * 2, ring * 2);
    x.strokeStyle = "rgba(255,122,147,.09)";
    x.lineWidth = 9;
    x.beginPath();
    x.arc(cx, cy, ring, 0, TAU);
    x.stroke();
    x.strokeStyle = "rgba(255,150,168,.6)";
    x.lineWidth = 1.1;
    x.stroke();
    x.lineWidth = 1;
    for (const [m, a] of [
      [1.66, 0.13],
      [2.35, 0.085],
      [3.4, 0.055],
      [5, 0.035],
    ]) {
      x.strokeStyle = `rgba(244,214,222,${a})`;
      x.beginPath();
      x.arc(cx, cy, ring * m, 0, TAU);
      x.stroke();
    }
    x.strokeStyle = "rgba(255,170,184,.42)";
    x.beginPath();
    for (let d = 0; d < 180; d++) {
      const a = (d * TAU) / 180 + spin,
        l = d % 15 ? (d % 5 ? 3 : 6) : 11,
        C = Math.cos(a),
        Q = -Math.sin(a),
        r0 = ring * 1.66;
      x.moveTo(cx + C * r0, cy + Q * r0);
      x.lineTo(cx + C * (r0 + l), cy + Q * (r0 + l));
    }
    x.stroke();
    SIGN.forEach((b, i) => {
      const p = plane(R, vec0(CON[i].ang)),
        a = Math.atan2(p[1], p[0]),
        rad = ring * 1.42,
        low = Math.sin(a) > 0.02;
      b.style.transform = `translate(${(cx + Math.cos(a) * rad).toFixed(2)}px,${(cy - S3.oy + Math.sin(a) * rad).toFixed(2)}px) translate(-50%,-50%) rotate(${(a + (low ? -Math.PI / 2 : Math.PI / 2)).toFixed(4)}rad)`;
    });
  }
  const DEEP = [
    [210, 0.7, 0.34, 5, 0.0011],
    [90, 1.15, 0.5, 13, 0.0026],
    [26, 1.8, 0.7, 30, 0.0055],
  ].map(([n, s, a, far, v], k) => ({
    s,
    a,
    far,
    v,
    P: Array.from({ length: n }, (_, i) => [
      hash(i * 3.1 + k * 71),
      hash(i * 5.7 + k * 37 + 9),
      hash(i + k * 13),
    ]),
  }));
  let gazeX = 0,
    gazeY = 0,
    eyeX = 0,
    eyeY = 0,
    eyeAt = -1e9;
  listen(
    window,
    "pointermove",
    (e) => {
      if (e.pointerType !== "touch") {
        eyeX = e.clientX / window.innerWidth - 0.5;
        eyeY = e.clientY / window.innerHeight - 0.5;
        if (stage.contains(e.target)) eyeAt = performance.now();
      }
    },
    { passive: true },
  );
  function drawDeep(x, now, w, h, k) {
    if (!still) {
      const t = Math.min(1, S3.dt / 420);
      gazeX += (eyeX - gazeX) * t;
      gazeY += (eyeY - gazeY) * t;
    }
    const mod = (a, n) => ((a % n) + n) % n,
      T = still || hold ? 0 : now;
    DEEP.forEach((L, d) => {
      L.P.forEach(([a, b, c]) => {
        const px =
            mod(a * (w + 60) - gazeX * L.far * 2 - spin * L.far * 9 - (T % 3.6e6) * L.v, w + 60) -
            30,
          py = mod(b * (h + 60) - gazeY * L.far * 2, h + 60) - 30;
        if (d < 2) {
          x.globalAlpha = k * L.a * (0.45 + 0.55 * c);
          x.fillStyle = `rgb(${TINT[c > 0.8 ? 0 : 2]})`;
          x.fillRect(px, py, L.s, L.s);
        } else {
          const s = 5 + c * 8;
          x.globalAlpha = k * L.a * (0.35 + 0.4 * c);
          x.drawImage(glow[2], px - s, py - s, s * 2, s * 2);
        }
      });
    });
    x.globalAlpha = 1;
  }
  function drawGlass(x, now, k) {
    // the same constellation again, upright and large enough to see
    const { x: gx, y: gy, w, h } = S3.glass;
    x.globalCompositeOperation = "lighter";
    x.lineCap = "round";
    x.lineJoin = "round";
    CON.forEach((c) => {
      if (c.hov < 0.01) return;
      const F = Math.min(w / c.w, h / c.h),
        at = (i) => {
          const p = plane(c.R, vec(i));
          return [gx + p[0] * F, gy + p[1] * F];
        },
        a = k * c.hov * c.hov;
      if (c.img) {
        c.ready = still ? 1 : Math.min(1, (c.ready || 0) + S3.dt / 260);
        x.save();
        x.transform(
          ...affine(
            c.a,
            c.a.map((p) => at(p[2])),
          ),
        );
        x.globalAlpha = 0.6 * a * c.ready;
        x.drawImage(c.img, 0, 0, c.size, c.size);
        x.restore();
      }
      x.beginPath();
      c.lines.forEach((l) => l.forEach((i, n) => (n ? x.lineTo(...at(i)) : x.moveTo(...at(i)))));
      x.globalAlpha = a;
      x.strokeStyle = "rgba(255,122,147,.18)";
      x.lineWidth = 5;
      x.stroke();
      x.strokeStyle = "rgba(255,214,204,.9)";
      x.lineWidth = 1.3;
      x.stroke();
      c.ids.forEach((i) => {
        const m = RAW[i * 4 + 2] / 100,
          [px, py] = at(i),
          s = Math.max(6, 24 - m * 4.4);
        x.drawImage(glow[tint(i)], px - s, py - s, s * 2, s * 2);
      });
    });
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }
  function drawStars(now, gap) {
    if (gap < 200) {
      slow += (gap - slow) * 0.03;
      if (slow > 24 && sharp > 1 && now - dawn > 4000) {
        sharp = Math.max(1, sharp - 0.35);
        slow = 16;
      }
    }
    const [x, w, h] = fit(
      sc,
      Math.min(sharp, Math.sqrt(3.6e6 / (sc.offsetWidth * sc.offsetHeight || 1))),
    );
    measureStars();
    const { cx: CX, cy: CY, tall } = S3,
      dt = Math.min(60, now - last);
    last = now;
    if (!cam.F) cam.F = zoomOf(CON[now3]);
    if (!dawn) {
      dawn = arrived = now;
      label();
    }
    if (fly) {
      const c = CON[now3],
        t = Math.min(1, (now - fly.t) / fly.d),
        s = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      zoom = fly.dir > 0 ? s : 1 - s;
      if (t > 0.7 && !fly.named) {
        fly.named = true;
        label();
      }
      if (t >= 1) {
        zoom = fly.dir > 0 ? 1 : 0;
        fly = null;
        arrived = now;
        cam = { R: c.R, F: zoomOf(c) };
        if (zoom) need(CON[nextUp()]);
        else roam = now;
      }
    } else if (!zoom) {
      // the ring drifts, and eases to a stop while you look at something
      const go = !hold && !grab && over < 0 && now - roam > 2500 ? 1 : 0;
      turnV += (go - turnV) * Math.min(1, dt / 350);
      spin -= dt * 0.000035 * turnV;
      if (!autoAt) {
        autoAt = now;
        [0, 1].forEach((k) => need(CON[TOUR[k]]));
        setTimeout(
          () =>
            (window.requestIdleCallback || setTimeout)(() => CON.forEach((c) => c.z && need(c))),
          1500,
        );
      }
      if (over >= 0 || hold || grab || document.hidden)
        autoAt = Math.max(autoAt, now - AUTO + 1200);
      else if (now - autoAt > AUTO) {
        autoAt = now;
        auto = (auto + 1) % TOUR.length;
        need(CON[TOUR[(auto + 1) % TOUR.length]]);
        label();
      }
    } else if (trip) {
      const t = Math.min(1, (now - trip.t) / trip.d),
        e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2,
        F1 = zoomOf(CON[now3]);
      cam.R = toR(slerp(trip.a, trip.b, e));
      cam.F =
        Math.exp(Math.log(trip.F) * (1 - e) + Math.log(F1) * e) *
        (1 - Math.min(0.42, (trip.d - 1700) / 3800) * Math.sin(Math.PI * e));
      if (t > 0.72 && !trip.named) {
        trip.named = true;
        arrived = now;
        label();
        need(CON[nextUp()]);
      }
      if (t >= 1) trip = null;
    } else if (roam) {
      if (!grab && now - roam > 4000) goSky(near);
    } else if (!hold && !grab && now - arrived > HOLD && !document.hidden) goSky(nextUp());
    const c0 = CON[now3],
      e = zoom,
      rise = still ? 1 : ss(0, 1600, now - dawn);
    let R = cam.R,
      F = cam.F,
      cx = CX,
      cy = CY;
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    // the canvas is taller than the screen: paint only the part that can be seen, and a margin for scrolling
    const box = sc.getBoundingClientRect(),
      seeA = Math.max(0, -box.top - 240),
      seeB = Math.min(h, window.innerHeight - box.top + 240);
    x.save();
    x.beginPath();
    x.rect(0, seeA, w, Math.max(0, seeB - seeA));
    x.clip();
    S3.see = [seeA, seeB];
    x.clearRect(0, seeA, w, Math.max(0, seeB - seeA));
    const pull = still || e ? 1 : 1 + 0.85 * (1 - ss(0, 3400, now - dawn)) ** 2;
    if (e < 1) {
      R = wheel();
      F = S3.F0 * pull;
      if (e) {
        R = toR(slerp(toQ(R), toQ(c0.R), e));
        F = S3.F0 * (zoomOf(c0) / S3.F0) ** e;
      }
      cx = S3.mx + (CX - S3.mx) * e;
      cy = S3.my + (CY - S3.my) * e;
    }
    const show = rise * (1 - ss(0, 0.35, e));
    signs.style.opacity = show.toFixed(3);
    signs.style.visibility = show > 0.01 ? "" : "hidden";
    signs.style.pointerEvents = fly ? "none" : "";
    S3.dt = dt;
    drawLens(x, now, w, h, R, F, cx, cy, rise, tall, e);
    if (show > 0.01) drawGlass(x, now, show);
    x.globalCompositeOperation = "destination-out";
    x.globalAlpha = 1;
    for (const [a, b] of [
      [0, S3.oy * 1.25],
      [h, S3.oy + S3.H * (0.93 - 0.1 * e)],
    ]) {
      const q = x.createLinearGradient(0, a, 0, b);
      q.addColorStop(0, "rgba(7,6,12,1)");
      q.addColorStop(0.12, "rgba(7,6,12,.94)");
      q.addColorStop(0.5, "rgba(7,6,12,.5)");
      q.addColorStop(1, "rgba(7,6,12,0)");
      x.fillStyle = q;
      x.fillRect(0, Math.min(a, b), w, Math.abs(a - b));
    }
    x.restore();
  }
  function drawLens(x, now, w, h, R, F, cx, cy, open, tall, e) {
    // e: 0 far out, only stars and the zodiac; 1 close in, everything
    const [r, u, f] = R;
    x.globalCompositeOperation = "source-over";
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "medium";
    x.globalAlpha = open * (0.8 + 0.1 * e);
    const lens = e ? mwC : milkyDisc(S3.mx, S3.my, w, h).c;
    if (e) {
      const q = fly || trip || grab ? 8 : 6;
      milky(R, F, cx, cy, w, h, q);
      mwC.style.transform = `scale(${q})`;
    } else {
      const k = (F / disc.F) * 6,
        half = disc.rad / 6;
      lens.style.transform = `translate(${cx}px,${cy}px) rotate(${-spin}rad) scale(${k}) translate(${-half}px,${-half}px)`;
    }
    mwC.style.visibility = e ? "visible" : "hidden";
    if (disc) disc.c.style.visibility = e ? "hidden" : "visible";
    back.style.opacity = (open * (0.8 + 0.1 * e)).toFixed(3);
    drawDeep(x, now, w, h, open * (1 - 0.55 * e));
    if (e < 0.4) drawWheel(x, now, open * (1 - ss(0, 0.35, e)), R, F, cx, cy);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "lighter";
    const at2 = (i) => {
        const p = plane(R, vec(i));
        return [cx + p[0] * F, cy + p[1] * F, p[2]];
      },
      live = e === 1 ? !trip || trip.named : !!fly && fly.dir > 0,
      lim = (tall ? 500 : 540) + (tall ? 140 : 165) * e,
      edge = -0.88 + 0.98 * e,
      near1 = ss(0.35, 1, e);
    const big = [];
    let lastA = ""; // the field: faint stars as grains, bright ones as light
    for (let i = 0, n = 0; i < STAR_N; i++, n += 3) {
      const a = SV[n],
        b = SV[n + 1],
        c = SV[n + 2],
        z = a * f[0] + b * f[1] + c * f[2];
      if (z < edge) continue;
      const k = (2 * F) / (1 + z),
        px = cx + (a * r[0] + b * r[1] + c * r[2]) * k,
        py = cy - (a * u[0] + b * u[1] + c * u[2]) * k;
      if (px < -40 || px > w + 40 || py < S3.see[0] - 40 || py > S3.see[1] + 40) continue;
      const m = RAW[i * 4 + 2],
        veil =
          e < 1
            ? 1 -
              (1 - e) *
                (tall ? 0.94 : 0.72) *
                (1 - ss(0.3, 0.95, Math.hypot(px - cx, py - cy) / (2 * F)))
            : 1;
      if (m < 430) {
        big.push([i, px, py, m / 100, veil]);
        continue;
      }
      if (m > lim) continue;
      const al = Math.round((0.95 - (m - 430) / 380) * 10) / 10,
        s = m < 520 ? 1.7 : m < 610 ? 1.25 : 0.9,
        col = `rgba(${TINT[tint(i)]},${(al * open * veil * (0.62 + 0.38 * e)).toFixed(2)})`;
      if (col !== lastA) x.fillStyle = lastA = col;
      x.fillRect(px - s / 2, py - s / 2, s, s);
    }
    CON.forEach((c, i) => {
      // figures bloom in and fade out with the visit
      const mine = i === now3 && live,
        want = mine ? 1 : 0,
        age = now - arrived;
      const hw = !zoom && !fly && i === current() ? 1 : 0;
      c.hov = still
        ? hw
        : c.hov + (hw - c.hov) * (1 - Math.exp(-S3.dt / (over >= 0 ? (hw ? 90 : 60) : 260)));
      c.glow = still ? want : c.glow + (want - c.glow) * (want ? 0.06 : 0.07);
      if (plane(R, c.f)[2] < edge + 0.05) return;
      if (e < 1 && c.hov > 0.01 && c.img) {
        x.save();
        x.transform(
          ...affine(
            c.a,
            c.a.map((p) => at2(p[2])),
          ),
        );
        x.globalAlpha = 0.5 * open * c.hov * (tall ? 0 : 1);
        x.drawImage(c.img, 0, 0, c.size, c.size);
        x.restore();
      }
      if (c.glow > 0.01 && c.img) {
        const T = affine(
            c.a,
            c.a.map((p) => at2(p[2])),
          ),
          br = still ? 1 : 0.93 + 0.07 * Math.sin(now / 1500),
          k = (still ? 1 : ss(250, 1700, age)) * c.glow;
        x.save();
        x.transform(...T);
        x.globalAlpha = 0.62 * br * open * (mine ? k : c.glow);
        x.drawImage(c.img, 0, 0, c.size, c.size);
        x.restore();
      }
      const rest = Math.max(
        c.z ? 0.62 * (1 - e) * (over >= 0 && !zoom && i !== over ? 0.55 : 1) : 0,
        c.hov * 0.95,
      );
      if (!mine && rest + near1 + c.glow < 0.01) return;
      let n = 0;
      const run = (still || !mine ? 1 : Math.min(1, age / 1700)) * c.len;
      x.lineCap = "round";
      c.lines.forEach((l) => {
        for (let j = 0; j < l.length - 1; j++, n++) {
          const k = Math.min(1, Math.max(0, run - n));
          if (!k) continue;
          const a = at2(l[j]),
            b = at2(l[j + 1]);
          if (Math.min(a[2], b[2]) < edge) continue;
          const D = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            g = Math.min(2 + 5 * near1, D * 0.2),
            vx = (b[0] - a[0]) / D,
            vy = (b[1] - a[1]) / D,
            e = g + (D - 2 * g) * k;
          x.beginPath();
          x.moveTo(a[0] + vx * g, a[1] + vy * g);
          x.lineTo(a[0] + vx * e, a[1] + vy * e);
          x.globalAlpha = open;
          if (mine) {
            x.strokeStyle = "rgba(255,122,147,.2)";
            x.lineWidth = 6;
            x.stroke();
            x.strokeStyle = "rgba(255,214,204,.92)";
            x.lineWidth = 1.4;
          } else {
            x.strokeStyle = `rgba(255,170,180,${Math.max(rest, 0.14 * near1 + 0.4 * c.glow).toFixed(3)})`;
            x.lineWidth = 1 + 0.5 * c.hov;
          }
          x.stroke();
          if (mine && k < 1) x.drawImage(glow[2], a[0] + vx * e - 26, a[1] + vy * e - 26, 52, 52);
        }
      });
      x.globalAlpha = 1;
    });
    const mineIds = live ? new Set(CON[now3].ids) : new Set(),
      wake = ss(0, 1500, now - arrived);
    for (const [i, px, py, m, veil] of big) {
      const hot = mineIds.has(i) ? (still ? 1 : wake) : 0,
        tw = still
          ? 1
          : 1 -
            (0.16 + 0.1 * hash(i)) *
              (0.5 + 0.5 * Math.sin(now * (0.0016 + hash(i + 5) * 0.0022) + i * 2.3)),
        p = Math.max(0.35, 2.3 - m * 0.42),
        s = (p * 13 + 5) * (1 + 0.55 * hot) * (tall ? 0.8 : 1) * (0.5 + 0.5 * e),
        g = glow[tint(i)];
      x.globalAlpha = open * veil * tw * Math.min(1, 0.55 + p * 0.3 + hot * 0.3);
      x.drawImage(g, px - s, py - s, s * 2, s * 2);
      if (hot) {
        x.globalAlpha = 0.5 * hot * tw * open;
        x.drawImage(g, px - s * 0.5, py - s * 0.5, s, s);
      }
      if (e > 0.3 && (m < 1.95 || (hot && m < 2.6))) {
        const L = (m < 1.95 ? (2.7 - m) * 15 : 10) * (1 + 0.5 * hot) * tw;
        x.globalAlpha = (0.42 + 0.4 * hot) * open * ss(0.3, 0.9, e);
        for (const [ax, ay] of [
          [1, 0],
          [0, 1],
        ]) {
          const v = x.createLinearGradient(px - ax * L, py - ay * L, px + ax * L, py + ay * L),
            c = TINT[tint(i)];
          v.addColorStop(0, `rgba(${c},0)`);
          v.addColorStop(0.5, `rgba(${c},.95)`);
          v.addColorStop(1, `rgba(${c},0)`);
          x.fillStyle = v;
          x.fillRect(
            ax ? px - L : px - 0.55,
            ax ? py - 0.55 : py - L,
            ax ? L * 2 : 1.1,
            ax ? 1.1 : L * 2,
          );
        }
      }
    }
    x.globalAlpha = 1;
    if (!still && !trip && !fly && e) {
      const c = now / 8000,
        q = (c % 1) * 9,
        n = Math.floor(c);
      if (q < 1) {
        const px = w * (0.3 + 0.6 * hash(n)),
          py = h * (0.06 + 0.35 * hash(n + 9)),
          e = 1 - (1 - q) ** 2,
          X = px - 190 * e,
          Y = py + 80 * e,
          g = x.createLinearGradient(X, Y, X + 95, Y - 40);
        g.addColorStop(0, `rgba(255,242,236,${Math.sin(q * Math.PI)})`);
        g.addColorStop(1, "rgba(255,160,175,0)");
        x.strokeStyle = g;
        x.lineWidth = 1.6;
        x.beginPath();
        x.moveTo(X, Y);
        x.lineTo(X + 95, Y - 40);
        x.stroke();
      }
    }
  }

  sc.before(back);
  const ro = new ResizeObserver(() => {
    S3 = null;
    kick();
  });
  ro.observe(stage);
  const io = new IntersectionObserver(
    ([en]) => {
      seen = en.isIntersecting;
      if (en.intersectionRatio > 0.18) met = true;
      kick();
    },
    { threshold: [0, 0.2] },
  );
  io.observe(sc);
  document.fonts?.ready.then(() => {
    S3 = null;
    kick();
  });
  return {
    destroy() {
      gone = true;
      cancelAnimationFrame(raf);
      clearTimeout(aimT);
      ends.abort();
      ro.disconnect();
      io.disconnect();
      $$(".ng-sky-signs,.ng-sky-side,.ng-sky-back").forEach((e) => e.remove());
      sc.getContext("2d").clearRect(0, 0, sc.width, sc.height);
    },
  };
}
