// PR #28 review S51-TC-2 (S5.1d4, T14): the writer's default client is
// logPrisma, never historyPrisma or the shared prisma, so a log write never
// takes a slot in the history reader's bounded pool (#26's cold budget).
// isWarm() cannot show this: only the reader's own query flips it.
import { describe, expect, test, vi } from "vitest";
import { defaultLogClient } from "./write";

const clients = vi.hoisted(() => ({
  prisma: { name: "prisma" },
  historyPrisma: { name: "historyPrisma" },
  logPrisma: { name: "logPrisma" },
}));
vi.mock("@/lib/prisma", () => clients);

describe("defaultLogClient (T14, S51-TC-2)", () => {
  test("resolves to logPrisma", async () => {
    const client = await defaultLogClient();
    expect(client).toBe(clients.logPrisma);
    expect(client).not.toBe(clients.historyPrisma);
    expect(client).not.toBe(clients.prisma);
  });
});
