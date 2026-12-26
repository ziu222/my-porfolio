import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const headers = readFileSync("public/_headers", "utf8");
const kept = [...headers.matchAll(/^\/assets\/(\w+)\/\*\n.*immutable/gm)].map((m) => m[1]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory()
      ? sources(`${dir}/${f.name}`)
      : /\.(tsx?|js|css|html)$/.test(f.name)
        ? [`${dir}/${f.name}`]
        : [],
  );
}

test("files kept for a year are only asked for with a version", () => {
  expect(kept.length).toBeGreaterThan(0);
  for (const file of sources("src")) {
    // film.js swaps this one for its versioned address
    const text = readFileSync(file, "utf8").replaceAll("/assets/film/cameo.png", "");
    for (const folder of kept)
      expect(`${file}: ${text.includes(`/assets/${folder}/`)}`).toBe(`${file}: false`);
  }
});

test("everything fetched ahead of time exists", () => {
  const page = readFileSync("src/components/nghia/nghia-page.tsx", "utf8");
  const list = page.slice(page.indexOf("const AHEAD"), page.indexOf("const noSubscribe"));
  const names = [...list.matchAll(/"([\w-]+(?:\.\w+)?)"/g)].map((m) => m[1]);
  const files = names.filter((n) => n !== "journey" && n !== "film");
  expect(files.length).toBe(18);
  for (const f of files)
    expect(
      existsSync(f.includes(".") ? `public/assets/film/${f}` : `public/assets/journey/${f}.webp`),
    ).toBe(true);
});
