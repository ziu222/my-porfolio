export type Ride = { destroy(): void };
export function mountRide(
  ride: HTMLElement,
  options: {
    /** "r,g,b" of the space around each stop, the last view included. */
    moods: string[];
    reduce: boolean;
  },
): Ride;
