import { AsyncLocalStorage } from "node:async_hooks";

/** The account that owns the original GainsTalk data (you). Other coaches get their own ids. */
export const OWNER = "owner";

const als = new AsyncLocalStorage<string>();

/** Run code as a specific coach, e.g. a webhook that knows which account a message arrived on. */
export function runAsCoach<T>(coachId: string, fn: () => T): T {
  return als.run(coachId, fn);
}

/** The coach set by runAsCoach, if any. */
export function contextCoach(): string | undefined {
  return als.getStore();
}
