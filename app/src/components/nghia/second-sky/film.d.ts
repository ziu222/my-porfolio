export type Film = {
  supported: boolean;
  ready: Promise<unknown>;
  play(on: boolean): void;
  setTail(v: number): void;
  setSound(on: boolean): void;
  destroy(): void;
};
export function mountFilm(
  host: HTMLElement,
  options: {
    reduce: boolean;
    /** 0..1 through the film. */
    onProgress(v: number): void;
    /** True once every project name has landed; false when the visitor smashes the worlds again. */
    onFinish(finished: boolean): void;
    /** The visitor used the film's own sound button. */
    onSound(on: boolean): void;
  },
): Promise<Film>;
