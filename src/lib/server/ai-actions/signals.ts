if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");

/** Redirect-free signal used by A2A core functions; actions map it to Next redirects. */
export class CoreActionSignal extends Error {
  readonly url: string;
  constructor(url: string) {
    super("core-action-redirect");
    this.name = "CoreActionSignal";
    this.url = url;
  }
}
export function isCoreActionSignal(value: unknown): value is CoreActionSignal {
  return value instanceof CoreActionSignal;
}
