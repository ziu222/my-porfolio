/**
 * The journey: one 2D canvas flown by the scrollbar. Worlds, stars, mist and the trail of light have
 * places in space; `flight` turns the scroll position into a camera and a point on the trail. The words
 * are DOM, moved by `words`. Let go between two stops and the page drifts to the next (`settle`).
 *
 * Earth and Moon textures: three-globe / globe.gl (MIT), from NASA imagery.
 */
import { asset } from "../../../lib/asset";

const TAU = Math.PI * 2;
const DX = [12, 34, 18]; // where the stars of the three facts hang; journey.css has the same numbers
const ss = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const rnd = (i) => {
  const s = Math.sin(i * 91.7 + 3.1) * 43758.5;
  return s - Math.floor(s);
};
const picture = async (name) => {
  const get = async () => {
    const res = await fetch(asset("journey", `${name}.webp`));
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return createImageBitmap(await res.blob());
  };
  return get().catch(async () => {
    await new Promise((r) => setTimeout(r, 1500));
    return get();
  });
};

export function mountRide(ride, { moods, reduce: still }) {
  const $ = (q, el = ride) => el.querySelector(q),
    $$ = (q) => [...ride.querySelectorAll(q)];
  const ends = new AbortController(),
    on = (el, type, fn, o) => el.addEventListener(type, fn, { ...o, signal: ends.signal });
  const stage = $(".ng-ride-stage"),
    cv = $("canvas"),
    x = cv.getContext("2d"),
    cards = $$(".ng-stop"),
    clouds = $$(".ng-ride-mood"),
    marks = $$(".ng-ride-plan li"),
    fills = $$(".ng-ride-plan i b"),
    title = $(".ng-ride-head"),
    LAST = cards.length - 1;
  // The road, in units where one screen height at distance 1 is 1. y points down. r is the radius of the ball inside the picture.
  const D = 1.7,
    WORLDS = [
      {
        src: "earth",
        at: [0, 0, 0],
        w: 5.257,
        h: (5.257 * 1100) / 3040,
        ax: 0.4114,
        ay: 0.6524,
        r: 0,
      },
      { src: "moon", at: [3.2, -1.6, 9], w: 1.32, r: 0.62 },
      { src: "medbook", at: [0.4, -0.4, 19], w: 1.55, r: 0.62 },
      { src: "dishcover", at: [4.4, -2.1, 30], w: 2.5, r: 0.64, zoom: 1.68 },
      { src: "atlas", at: [0.9, -0.7, 41], w: 1.55, r: 0.62 },
      { src: "sun", at: [4.3, -2, 53], w: 3.4, r: 0.37 },
    ];
  // A picture costs the most the first time it is drawn, so each is drawn once, unseen, while the page rests.
  const fresh = [];
  for (const o of WORLDS) {
    o.h ||= o.w;
    o.ax ??= 0.5;
    o.ay ??= 0.5;
    void picture(o.src).then(
      (b) => {
        o.img = b;
        o.born = performance.now();
        fresh.push(b);
        wake();
      },
      () => {},
    );
  }

  // The last view: the light comes down on the horizon of a new world, and the sun rises there.
  const APEX = 0.25,
    GOAL = [2.7, -2.1, 63],
    FROM = [GOAL[0], GOAL[1] - APEX * 5, GOAL[2] - 5]; // FROM is where the camera ends
  let W, H, tall, VIEW;
  let SKY = null;

  function measure() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    tall = W <= 820;
    SKY = null;
    const d = Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(3.4e6 / (W * H)));
    cv.width = W * d;
    cv.height = H * d;
    x.setTransform(d, 0, 0, d, 0, 0);
    // where each world sits on the screen when you arrive
    const k = tall
      ? Math.max(1, (0.84 * H) / W) * (H < 760 ? 1.55 : 1.18)
      : Math.max(1, (1.45 * H) / W);
    // VIEW: what the camera looks at on each stop, how far away it is and where it sits on the screen
    VIEW = WORLDS.map((o, i) => ({
      at: o.at,
      d: D * k * (o.zoom || 1),
      x: tall ? 0 : i ? (0.238 * W) / H : (0.2 * W) / H,
      y: i ? (tall ? (H < 760 ? -0.29 : -0.26) : -0.01) : tall ? -0.02 : 0.16,
    }));
    VIEW.push({ at: GOAL, d: 5, x: 0, y: APEX });
    for (const f of $$(".ng-facts")) {
      const l = [...f.querySelectorAll("li")];
      $("path", f).setAttribute(
        "d",
        l
          .map((e, i) => {
            const a = l[i - 1],
              y = e.offsetTop + 12;
            if (!a) return "";
            const x0 = DX[i - 1],
              y0 = a.offsetTop + 12,
              p = 9 / Math.hypot(DX[i] - x0, y - y0);
            return `M${mix(x0, DX[i], p)} ${mix(y0, y, p)}L${mix(x0, DX[i], 1 - p)} ${mix(y0, y, 1 - p)}`;
          })
          .join(""),
      );
    }
    for (const v of VIEW) v.cam = [v.at[0] - v.x * v.d, v.at[1] - v.y * v.d, v.at[2] - v.d];
    wake();
  }
  // the trail: up from Ho Chi Minh City, under and round each world, and on
  const KNOT = [
      [0, 0, 0],
      [0.05, -0.7, 0.35],
    ],
    at = [0.0];
  WORLDS.slice(1).forEach((o) => {
    const [a, b, c] = o.at,
      r = o.r;
    KNOT.push([a - r * 2.4, b + r * 1.2, c - 2.4], [a - r * 0.95, b + r * 1.05, c - 0.9]);
    at.push(KNOT.length);
    KNOT.push([a - r * 0.05, b + r * 0.66, c - r * 0.8], [a + r * 1.3, b - r * 0.25, c + r * 0.5]);
  });
  for (const [a, b, z] of [
    [1.5, 0.2, 1.4],
    [0.98, -0.02, 2.6],
    [0.62, 0.09, 3.6],
    [0.28, 0.185, 4.4],
  ])
    KNOT.push([FROM[0] + a * z, FROM[1] + b * z, FROM[2] + z]);
  at.push(KNOT.length);
  KNOT.push(GOAL);
  const STEP = 26,
    ROAD = [];
  for (let i = 0; i < KNOT.length - 1; i++)
    for (let j = 0; j < STEP; j++) {
      const p = [
          KNOT[Math.max(0, i - 1)],
          KNOT[i],
          KNOT[i + 1],
          KNOT[Math.min(KNOT.length - 1, i + 2)],
        ],
        t = j / STEP,
        q = t * t,
        c = q * t;
      ROAD.push(
        [0, 1, 2].map(
          (n) =>
            0.5 *
            (2 * p[1][n] +
              (p[2][n] - p[0][n]) * t +
              (2 * p[0][n] - 5 * p[1][n] + 4 * p[2][n] - p[3][n]) * q +
              (3 * p[1][n] - p[0][n] - 3 * p[2][n] + p[3][n]) * c),
        ),
      );
    }
  // distance flown along the road, so the light keeps an even pace
  const FLOWN = [0];
  ROAD.push(GOAL);
  for (let i = 1; i < ROAD.length; i++)
    FLOWN.push(FLOWN[i - 1] + Math.hypot(...ROAD[i].map((v, n) => v - ROAD[i - 1][n])));
  const soft = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  // One leg: the next world grows by the same share every moment, and slides to its place on the screen.
  function flight(u) {
    const i = Math.min(LAST - 1, Math.floor(u)),
      t = soft(0.02, 0.98, u - i),
      a = VIEW[i],
      b = VIEW[i + 1],
      d0 = b.at[2] - a.cam[2],
      d = d0 * (b.d / d0) ** t,
      s = Math.sin(Math.PI * t);
    const x = mix((b.at[0] - a.cam[0]) / d0, b.x, t) + s * (tall ? 0.16 : 0.1),
      y = mix((b.at[1] - a.cam[1]) / d0, b.y, t) + s * (i ? 0.03 : 0.17),
      f = 1 - Math.max(0, 1 - (d0 - d) / (d0 - b.d)) ** 1.9;
    const from = FLOWN[at[i] * STEP],
      goal = from + (FLOWN[Math.min(ROAD.length - 1, at[i + 1] * STEP)] - from) * f;
    let h = at[i] * STEP;
    h = Math.min(h, ROAD.length - 2);
    while (h < ROAD.length - 2 && FLOWN[h + 1] < goal) h++;
    return {
      cam: [b.at[0] - x * d, b.at[1] - y * d, b.at[2] - d],
      head: h + Math.min(1, (goal - FLOWN[h]) / (FLOWN[h + 1] - FLOWN[h])),
      roll: Math.sin(TAU * t) * s * (i % 2 ? 0.045 : -0.045),
    };
  }

  const glow = (c, n = 64) => {
    const k = document.createElement("canvas");
    k.width = k.height = n * 2;
    const g = k.getContext("2d"),
      q = g.createRadialGradient(n, n, 0, n, n, n);
    q.addColorStop(0, `rgba(255,250,244,1)`);
    q.addColorStop(0.12, `rgba(${c},.75)`);
    q.addColorStop(0.4, `rgba(${c},.18)`);
    q.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = q;
    g.fillRect(0, 0, n * 2, n * 2);
    return k;
  };
  const HEAD = glow("255,140,155"),
    SOFT = glow("255,214,205", 32),
    BOX = 14;
  const STARS = Array.from({ length: 620 }, (_, i) => [
    (rnd(i) - 0.5) * BOX * 2.4,
    (rnd(i + 999) - 0.5) * BOX * 1.6,
    rnd(i + 4999) * BOX,
    rnd(i + 77),
  ]);
  const FAR = Array.from({ length: 260 }, (_, i) => [rnd(i + 31), rnd(i + 631), rnd(i + 1231)]);

  const MIST = [];
  void picture("mist").then(
    (m) =>
      WORLDS.forEach((o, i) => {
        const n = WORLDS[i + 1]?.at || [o.at[0] - 1.6, o.at[1], o.at[2] + 14],
          c = document.createElement("canvas"),
          g = c.getContext("2d");
        c.width = c.height = 640;
        g.drawImage(m, 0, 0);
        g.globalCompositeOperation = "source-in";
        g.fillStyle = `rgb(${moods[i + 1]
          .split(",")
          .map((v) => Math.min(255, v * 1.35))
          .join(",")})`;
        g.fillRect(0, 0, 640, 640);
        [
          [0.22, -2.1, 0.9, 6.5],
          [0.5, 2.3, -0.8, 7],
          [0.82, -1.2, -0.7, 5],
        ].forEach(([f, dx, dy, w], j) =>
          MIST.push({
            img: c,
            w,
            turn: rnd(i * 7 + j) * TAU,
            at: [mix(o.at[0], n[0], f) + dx, mix(o.at[1], n[1], f) + dy, mix(o.at[2], n[2], f)],
          }),
        );
      }),
    () => {},
  );

  let ease = 0,
    u = 0,
    want = 0,
    last = 0,
    raf = 0,
    seen = false,
    gone = false,
    tx = 0,
    ty = 0,
    mx = 0,
    my = 0,
    was = [0, 0, 0],
    shown = -1;
  function wake() {
    if (!raf && seen && !gone) raf = requestAnimationFrame(frame);
  }
  const leg = () => (ride.offsetHeight - H) / LAST,
    spot = () => -ride.getBoundingClientRect().top / leg();
  // Every stop holds for a moment: the first and last tenth of a leg barely move.
  const hold = (v) => {
    const i = Math.min(LAST - 1, Math.floor(v)),
      t = Math.min(1, Math.max(0, (v - i - 0.09) / 0.82));
    return i + mix(v - i, t, 0.92);
  };
  let dir = 1,
    before = 0;
  function read() {
    const v = spot();
    if (Math.abs(v - before) > 0.001) {
      dir = Math.sign(v - before);
      before = v;
    }
    want = hold(Math.min(LAST, Math.max(0, v)));
    if (still) want = Math.round(want);
    wake();
  }

  // Let go between two stops and the page drifts on to the next one. Any new input takes over at once.
  let drift = 0,
    idle = 0,
    byHand = false,
    touching = false;
  const stopDrift = () => {
    cancelAnimationFrame(drift);
    drift = 0;
  };
  function driftTo(i) {
    stopDrift();
    byHand = false;
    const from = scrollY,
      to = scrollY + ride.getBoundingClientRect().top + i * leg(),
      far = Math.abs(to - from) / leg(),
      ms = still ? 0 : 420 + 620 * Math.min(4, far);
    let t0;
    const step = (now) => {
      t0 ??= now;
      const t = ms ? Math.min(1, (now - t0) / ms) : 1,
        e = t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
      scrollTo({ top: from + (to - from) * e, behavior: "instant" });
      drift = t < 1 ? requestAnimationFrame(step) : 0;
    };
    drift = requestAnimationFrame(step);
  }
  function settle() {
    if (!byHand || touching || drift || still) return;
    const v = spot(),
      i = Math.floor(v),
      f = v - i;
    if (v <= 0 || v >= LAST) return;
    byHand = false;
    const to = dir > 0 ? (f > 0.06 ? i + 1 : i) : f < 0.94 ? i : i + 1;
    if (Math.abs(to - v) > 0.012) driftTo(to);
  }
  const later = () => {
      clearTimeout(idle);
      idle = setTimeout(settle, 170);
    },
    hand = () => {
      stopDrift();
      byHand = true;
      later();
    };
  function frame(now) {
    raf = 0;
    const moving = Math.abs(want - u) + Math.abs(want - ease) > 0.0006;
    if (!moving && now - last < 30) return wake();
    const dt = Math.min(60, now - last || 16);
    last = now;
    {
      const k = 1 - Math.exp(-dt / 105);
      ease += (want - ease) * k;
      u += (ease - u) * k;
      if (still || !moving) u = ease = want;
    } // two steps: it starts as gently as it stops
    tx += (mx - tx) * (1 - Math.exp(-dt / 500));
    ty += (my - ty) * (1 - Math.exp(-dt / 500));
    draw(now, dt);
    words();
    if (!moving) {
      if (fresh.length) {
        x.globalAlpha = 0.01;
        x.drawImage(fresh.pop(), 0, 0, 2, 2);
      } else if (!SKY && NEW.dusk && NEW.dawn) horizon();
    }
    if (!still) wake();
  }
  function draw(now, dt) {
    const go = flight(u),
      C = go.cam,
      idle = still ? 0 : now / 1000;
    C[0] += tx * 0.09 + Math.sin(idle * 0.23) * 0.018;
    C[1] += ty * 0.06 + Math.sin(idle * 0.31) * 0.014;
    const cx = W / 2,
      cy = H / 2,
      vz = still ? 0 : Math.max(-0.5, Math.min(0.5, C[2] - was[2]));
    was = C;
    const P = (p) => {
      const z = p[2] - C[2];
      return [cx + ((p[0] - C[0]) / z) * H, cy + ((p[1] - C[1]) / z) * H, z];
    };
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    x.clearRect(0, 0, W, H);
    x.save();
    x.translate(cx, cy);
    x.rotate(go.roll);
    x.translate(-cx, -cy);
    x.fillStyle = "#f4e6e4";
    for (const [a, b, c] of FAR) {
      x.globalAlpha = 0.18 + 0.5 * c * c;
      const s = c > 0.9 ? 1.7 : 1;
      x.fillRect(
        (a * 1.1 * W - tx * 8 - C[0] * 5 + W * 9) % (W * 1.1),
        (b * 1.1 * H - ty * 6 - C[1] * 5 + H * 9) % (H * 1.1),
        s,
        s,
      );
    }
    // near stars stream past, and stretch with speed
    x.strokeStyle = "#ffe9e4";
    x.lineCap = "round";
    for (const [a, b, c, m] of STARS) {
      const z = ((((c - C[2]) % BOX) + BOX) % BOX) + 0.15;
      if (z > BOX - 0.2) continue;
      const X =
          cx + ((((((a - C[0]) % (BOX * 2.4)) + BOX * 3.6) % (BOX * 2.4)) - BOX * 1.2) / z) * H,
        Y = cy + ((((((b - C[1]) % (BOX * 1.6)) + BOX * 2.4) % (BOX * 1.6)) - BOX * 0.8) / z) * H;
      if (X < -20 || X > W + 20 || Y < -20 || Y > H + 20) continue;
      const s = Math.min(2.4, 0.5 + (1.5 / z) * (0.4 + m)),
        al = (0.25 + 0.75 * m) * ss(BOX, BOX * 0.55, z) * ss(0.15, 0.9, z);
      x.globalAlpha = al;
      const z0 = z + vz * 2.2;
      if (Math.abs(vz) > 0.012 && z0 > 0.1) {
        x.lineWidth = s;
        x.beginPath();
        x.moveTo(X, Y);
        x.lineTo(cx + ((X - cx) * z) / z0, cy + ((Y - cy) * z) / z0);
        x.stroke();
      } else x.fillRect(X - s / 2, Y - s / 2, s, s);
    }
    const h = go.head,
      hi = Math.min(ROAD.length - 2, Math.floor(h)),
      hp = ROAD[hi].map((v, n) => mix(v, ROAD[hi + 1][n], h - hi)),
      order = [...WORLDS, ...MIST].sort((a, b) => b.at[2] - a.at[2]);
    let far = Infinity;
    for (const o of order) {
      if (o.turn !== undefined) {
        mist(P, o);
        continue;
      }
      road(P, h, hp, o.at[2] - (o.r ? 0 : 1), far, now);
      world(P, o);
      far = o.at[2] - (o.r ? 0 : 1);
    }
    road(P, h, hp, -9, far, now);
    const q = P(hp);
    if (q[2] > 0.1) {
      const s =
        Math.min(150, Math.max(16, (0.13 / q[2]) * H)) * (0.94 + 0.06 * Math.sin(now / 420));
      x.globalCompositeOperation = "lighter";
      x.globalAlpha = 1 - 0.8 * ss(LAST - 0.12, LAST, u);
      x.drawImage(HEAD, q[0] - s, q[1] - s, s * 2, s * 2);
    }
    x.restore();
    if (u > LAST - 0.6) dawn(C, now);
  }
  const NEW = {};
  for (const n of ["dusk", "dawn"])
    void picture(n).then(
      (b) => {
        NEW[n] = b;
        fresh.push(b);
        wake();
      },
      () => {},
    );
  const SUN = glow("255,206,176", 200),
    HAZE = glow("255,120,120", 128),
    MOTES = Array.from({ length: 34 }, (_, i) => [
      (rnd(i + 5) + rnd(i + 55) - 1) * 0.62,
      rnd(i + 105),
      0.4 + rnd(i + 155),
      rnd(i + 205) * TAU,
    ]);
  // The horizon before and after sunrise, put together once per screen size, so a frame costs one picture instead of six.
  function horizon() {
    const w = tall ? Math.max(W * 2.2, H * 1.05) : Math.max(W * 1.12, H * 1.62),
      h = (w * 1400) / 2600,
      S = Math.min(H, w * 0.5),
      d = cv.width / W,
      m = 30,
      cw = W + m * 2,
      top = S * 0.62,
      ch = top + H * (0.5 - APEX) + 24,
      X = cw / 2;
    const make = (lit) => {
      const c = document.createElement("canvas"),
        g = c.getContext("2d");
      c.width = cw * d;
      c.height = ch * d;
      g.scale(d, d);
      if (lit) {
        g.globalAlpha = 0.5;
        g.drawImage(HAZE, X - S * 1.15, 0, S * 2.3, top * 2);
        g.globalAlpha = 1;
      }
      g.drawImage(NEW.dusk, X - w / 2, top - (h * 520) / 1400, w, h);
      if (lit) {
        g.globalCompositeOperation = "lighter";
        g.drawImage(NEW.dawn, X - w / 2, top - (h * 520) / 1400, w, h);
        g.globalAlpha = 0.9;
        g.drawImage(HAZE, X - S * 0.95, top - S * 0.012, S * 1.9, S * 0.024);
        g.globalAlpha = 0.3;
        g.drawImage(SUN, X - S * 0.24, top - S * 0.05, S * 0.48, S * 0.1);
      }
      return c;
    };
    SKY = { S, cw, ch, top, R: (w * 2250) / 2600, dusk: make(false), dawn: make(true) };
  }
  function dawn(C, now) {
    if (!NEW.dusk || !NEW.dawn) return;
    if (!SKY) horizon();
    const { S, cw, ch, top, R } = SKY,
      rise = soft(LAST - 0.6, LAST - 0.02, u),
      lit = soft(LAST - 0.2, LAST, u),
      flash = Math.sin(Math.PI * ss(LAST - 0.16, LAST + 0.05, u)),
      calm = still ? 1 : 0.94 + 0.06 * Math.sin(now / 1900);
    const X = W / 2 - (C[0] - FROM[0]) * (rise > 0.99 ? H / 5 : 0),
      Y = H * (0.5 + APEX) + (1 - rise) * H * 0.55,
      L = X - cw / 2,
      T = Y - top;
    const spot = (im, y, rx, ry, a) => {
      if (a < 0.01) return;
      x.globalAlpha = Math.min(1, a);
      x.drawImage(im, X - rx, y - ry, rx * 2, ry * 2);
    };
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    if (lit < 0.995) x.drawImage(SKY.dusk, L, T, cw, ch);
    if (lit > 0.005) {
      x.globalAlpha = lit;
      x.drawImage(SKY.dawn, L, T, cw, ch);
    }
    if (!lit) return;
    const r = S * 0.05,
      sy = Y + r * 1.5 - lit * r * 1.95; // the sun, cut off by the edge of the world
    x.save();
    x.beginPath();
    x.rect(0, 0, W, H);
    x.arc(X, Y + R, R, 0, TAU);
    x.clip("evenodd");
    x.globalCompositeOperation = "lighter";
    spot(SUN, sy, r * 4.4, r * 4.4, 0.7 * lit * calm);
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = lit;
    x.fillStyle = "#fff6ea";
    x.beginPath();
    x.arc(X, sy, r, 0, TAU);
    x.fill();
    x.restore();
    x.globalCompositeOperation = "lighter";
    spot(SUN, Y, S * 0.34, S * 0.1, flash * lit * 0.8);
    spot(SUN, Y, S * 0.5, S * 0.5, 0.5 * flash * lit);
    for (const [a, b, m, p] of MOTES) {
      const t = still ? b : (b + (now / 26000) * m) % 1,
        s = 1.6 + 3.2 * m;
      x.globalAlpha = 0.75 * lit * Math.sin(Math.PI * t) ** 1.5 * (1 - 0.5 * Math.abs(a));
      x.drawImage(
        SOFT,
        X + (a + Math.sin(t * 5 + p) * 0.02) * S - s,
        Y - t * S * 0.46 - s,
        s * 2,
        s * 2,
      );
    }
  }
  function mist(P, o) {
    const [X, Y, z] = P(o.at),
      a = 0.5 * ss(0.5, 3, z) * ss(13, 7, z),
      s = (o.w / z) * H;
    if (a < 0.01 || X + s / 2 < 0 || X - s / 2 > W || Y + s / 2 < 0 || Y - s / 2 > H) return;
    x.save();
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = a;
    x.translate(X, Y);
    x.rotate(o.turn);
    x.drawImage(o.img, -s / 2, -s / 2, s, s);
    x.restore();
  }
  function world(P, o) {
    const [X, Y, z] = P(o.at);
    if (!o.img || z < 0.3 || z > 34) return;
    const w = (o.w / z) * H,
      h = (o.h / z) * H,
      sun = o.src === "sun";
    x.globalCompositeOperation = "source-over";
    x.globalAlpha =
      ss(0.3, 1.25, z) * ss(11.2, 8.6, z) * (still ? 1 : ss(0, 700, performance.now() - o.born));
    if (X - w * o.ax > W || X + w * (1 - o.ax) < 0 || Y - h * o.ay > H) return;
    x.drawImage(o.img, X - w * o.ax, Y - h * o.ay, w, h);
    if (sun && z > 5) {
      x.globalCompositeOperation = "lighter";
      const s = 30 + 14 * ss(40, 5, z);
      x.globalAlpha = 0.7 * ss(4, 9, z) * ss(11.2, 8.6, z);
      x.drawImage(SOFT, X - s, Y - s, s * 2, s * 2);
    }
  }
  function road(P, h, hp, z0, z1, now) {
    // the part of the trail between two depths, far end first
    x.globalCompositeOperation = "lighter";
    let b = null;
    for (let i = ROAD.length - 1; i >= 0; i--) {
      const w = ROAD[i];
      if (w[2] < z0 || w[2] >= z1) {
        b = null;
        continue;
      }
      const a = P(w);
      if (a[2] < 0.12) {
        b = null;
        continue;
      }
      if (i > h) {
        // not flown yet: a dotted plan, unfinished at the far end
        if (
          i % 2 === 0 &&
          a[0] > -W * 0.05 &&
          a[0] < W * 1.05 &&
          a[1] > -W * 0.05 &&
          a[1] < H + W * 0.05
        ) {
          const s = Math.min(3, Math.max(1.15, (0.006 / a[2]) * H));
          x.globalAlpha =
            0.85 *
            ss(18, 2, a[2]) *
            ss(1.2, 2.6, a[2]) *
            ss(ROAD.length, ROAD.length - 60, i) *
            ss(0, 26, i - h);
          x.fillStyle = "#ffb3c2";
          x.beginPath();
          x.arc(a[0], a[1], s, 0, TAU);
          x.fill();
        }
        b = null;
        continue;
      }
      b ||= i + 1 > h ? P(hp) : null;
      const out = 60 + W * 0.05; // widest glow, and room for the tilt
      if (
        b &&
        Math.max(a[0], b[0]) > -out &&
        Math.min(a[0], b[0]) < W + out &&
        Math.max(a[1], b[1]) > -out &&
        Math.min(a[1], b[1]) < H + out
      ) {
        const k = Math.exp(-(h - i) / 34),
          g = Math.min(9, Math.max(0.9, (0.0085 / a[2]) * H)) * (0.55 + 0.45 * k),
          fade = ss(26, 6, a[2]) * ss(0.12, 0.5, a[2]);
        x.beginPath();
        x.moveTo(b[0], b[1]);
        x.lineTo(a[0], a[1]);
        x.strokeStyle = "#ff5f80";
        x.lineCap = "butt";
        x.globalAlpha = (0.03 + 0.055 * k) * fade;
        for (const w of [8, 5.6, 3.8, 2.4, 1.5]) {
          x.lineWidth = g * w;
          x.stroke();
        }
        x.strokeStyle = k > 0.5 ? "#fff0ea" : "#ffb9c0";
        x.globalAlpha = (0.42 + 0.58 * k) * fade;
        x.lineWidth = g * 0.75;
        x.lineCap = "round";
        x.stroke();
      }
      b = a;
    }
  }
  function words() {
    cards.forEach((c, i) => {
      const d = u - i,
        end = i === LAST,
        come = Math.min(1, Math.max(0, (d + 0.42) / 0.36)),
        leave = end ? 0 : Math.min(1, Math.max(0, (d - 0.13) / 0.24)),
        key = come * 9 + leave;
      if (c.key === key) return;
      c.key = key;
      c.style.visibility = come > 0 && leave < 1 ? "visible" : "hidden";
      if (!(come > 0 && leave < 1)) return;
      c.style.transform = `translate(${end ? "-50%" : 0},${tall && !end ? 0 : -50}%)`;
      c.parts ||= {
        b: [...c.querySelectorAll(".ng-stop-letters b")],
        w: [...c.querySelectorAll("p span")],
        role: $(".ng-stop-role", c),
        beam: $(".ng-stop-beam", c),
        go: $(".ng-stop-go", c),
        f: [...c.querySelectorAll(".ng-facts li")],
        line: $(".ng-facts path", c),
        row: [...c.querySelectorAll(".ng-repos li")],
        thread: $(".ng-repos svg", c),
      };
      // each piece has its turn: role, letters, line of light, words
      const show = (el, from, len, rise) => {
        if (!el) return;
        const a = soft(from, from + len, come),
          b = soft(from * 0.5, from * 0.5 + 0.5, leave);
        el.style.opacity = (a * (1 - b)).toFixed(3);
        el.style.transform = still
          ? ""
          : `translateY(${((1 - a) * rise - b * rise * 0.8).toFixed(2)}px)`;
      };
      const { b, w, role, beam, go, f, line, row, thread } = c.parts;
      show(role, 0, 0.4, 18);
      b.forEach((el, n) => show(el, 0.05 + (0.4 * n) / b.length, 0.45, 54));
      w.forEach((el, n) => show(el, 0.4 + (0.25 * n) / w.length, 0.35, 16));
      show(go, 0.5, 0.35, 16);
      row.forEach((el, n) => show(el, 0.45 + 0.07 * n, 0.27, 14));
      if (thread) {
        thread.style.clipPath = `inset(-20px ${(100 - 100 * soft(0.5, 1, come)).toFixed(1)}% -20px 0)`;
        thread.style.opacity = 1 - soft(0.05, 0.5, leave);
      }
      f.forEach((el, n) => show(el, 0.5 + 0.12 * n, 0.26, 14));
      if (line) {
        line.style.strokeDashoffset = 1 - soft(0.62, 1, come);
        line.style.opacity = 1 - soft(0.05, 0.5, leave);
      }
      beam.style.transform = `scaleX(${soft(0.3, 0.9, come).toFixed(4)})`;
      beam.style.opacity = 1 - soft(0.1, 0.7, leave);
    });
    clouds.forEach((m, i) => {
      const a = 1 - ss(0.15, 0.95, Math.abs(u - i));
      m.style.opacity = a.toFixed(3);
      m.style.visibility = a ? "visible" : "hidden";
    });
    const n = Math.min(LAST, Math.floor(u + 0.2));
    fills.forEach((f, i) => {
      f.style.transform = `scaleX(${Math.min(1, Math.max(0, u - i)).toFixed(4)})`;
    });
    title.style.opacity = 1 - (tall || H <= 820 ? ss(0.1, 0.4, u) : ss(LAST - 0.8, LAST - 0.4, u));
    if (n !== shown) {
      shown = n;
      stage.style.setProperty("--shade", n === LAST ? (tall ? 0.12 : 0.55) : 1);
      marks.forEach((m, i) => {
        m.dataset.at = i === n ? "now" : i < n ? "past" : "next";
        m.firstChild.toggleAttribute("aria-current", i === n);
      });
    }
  }
  void document.fonts?.ready.then(() => {
    if (!gone) {
      measure();
      read();
    }
  });
  measure();
  read(); // before any listener: a pointer move needs W and H
  on($(".ng-ride-plan"), "click", (e) => {
    const b = e.target.closest("button");
    if (b) driftTo(+b.dataset.i);
  });
  on(window, "wheel", hand, { passive: true });
  // a press takes over from the drift too, or it would drag the page back from where a link leads
  for (const type of ["pointerdown", "click"])
    on(window, type, () => drift && hand(), { capture: true });
  on(
    window,
    "touchstart",
    () => {
      touching = true;
      stopDrift();
    },
    { passive: true },
  );
  on(window, "touchmove", hand, { passive: true });
  for (const n of ["touchend", "touchcancel"])
    on(
      window,
      n,
      () => {
        touching = false;
        later();
      },
      { passive: true },
    );
  on(window, "keydown", (e) => {
    if (
      ["ArrowUp", "ArrowDown", "PageUp", "PageDown", " ", "Home", "End"].includes(e.key) &&
      !(e.key === " " && e.target.closest?.("button,a,input,textarea"))
    )
      hand();
  });
  on(
    window,
    "pointermove",
    (e) => {
      if (e.pointerType !== "touch" && !still) {
        mx = e.clientX / W - 0.5;
        my = e.clientY / H - 0.5;
      }
    },
    { passive: true },
  );
  on(
    window,
    "scroll",
    () => {
      read();
      if (byHand) later();
    },
    { passive: true },
  );
  const onSize = new ResizeObserver(() => {
    measure();
    read();
  });
  onSize.observe(stage);
  const onSee = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !seen) u = ease = want;
    seen = e.isIntersecting;
    wake();
  });
  onSee.observe(stage);
  return {
    destroy() {
      gone = true;
      ends.abort();
      cancelAnimationFrame(raf);
      stopDrift();
      clearTimeout(idle);
      onSize.disconnect();
      onSee.disconnect();
    },
  };
}
