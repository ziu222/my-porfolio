/** Star catalogue, constellation lines and Milky Way outline (public/assets/sky/sky.json). */
export type SkyData = { c: unknown[]; stars: string; mw: string };
export type Sky = { destroy(): void };
export function loadSky(): Promise<SkyData>;
export function mountSky(
  stage: HTMLElement,
  options: {
    data: SkyData;
    /** The section heading that lies over the sky; the large figure starts below it. */
    head: HTMLElement;
    reduce: boolean;
  },
): Sky;
