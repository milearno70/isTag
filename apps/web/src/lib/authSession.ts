import { getSession } from "./redisState";
import type { User } from "./mockStore";

export async function getUserBySessionAsync(sessionToken: string | undefined): Promise<User | null> {
  return getSession(sessionToken);
}

export async function destroySessionAsync(sessionToken: string | undefined): Promise<void> {
  const { deleteSession } = await import("./redisState");
  await deleteSession(sessionToken);
}
