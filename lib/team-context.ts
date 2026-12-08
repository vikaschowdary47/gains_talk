import { AsyncLocalStorage } from "node:async_hooks";

/** The original GainsTalk account (you). It's also a team, with this id. */
export const OWNER = "owner";

const als = new AsyncLocalStorage<string>();

/**
 * Run code for a specific team without a signed-in person, e.g. a webhook that
 * knows which Instagram account a message arrived on, or a client's check-in link.
 * Code run this way acts for the team itself, with full access to its data.
 */
export function runAsTeam<T>(teamId: string, fn: () => T): T {
  return als.run(teamId, fn);
}

/** The team set by runAsTeam, if any. */
export function contextTeam(): string | undefined {
  return als.getStore();
}
