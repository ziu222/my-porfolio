/** One version per folder of public/assets, made from the files in it (vite.config.ts). */
declare const __ASSET_VERSIONS__: Record<string, string>;
const versions: Record<string, string> =
  typeof __ASSET_VERSIONS__ === "undefined" ? {} : __ASSET_VERSIONS__;

/**
 * The address of a file in /assets/<folder>/, with the folder's version on it. Browsers keep these for
 * a year (public/_headers); replacing a file changes the version, so nobody is served an old picture.
 */
export function asset(folder: string, file: string) {
  const v = versions[folder];
  return `/assets/${folder}/${file}${v ? `?v=${v}` : ""}`;
}
