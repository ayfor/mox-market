// S0.7 T3 (AC-2 log half, AC-4; S0.7d2): the writer's and the disagree
// path's ports fit Prisma's generated client structurally, so defaultLogClient
// needs no cast and a schema change that breaks the insert fails tsc here and
// in write.ts. LoggedCategory is a type alias so it is an InputJsonObject; an
// interface would not be (no implicit index signature), and that one rule was
// the whole reason for S5.1's double cast of logPrisma to LogWriteClient.
// Type imports only, so server-only is never loaded.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { describe, expectTypeOf, test } from "vitest";
import type { DisagreeClient } from "./disagree";
import type { LoggedCategory, LogRow } from "./types";
import type { LogWriteClient, LogWriteTx } from "./write";

describe("the log ports fit Prisma's client (S0.7 T3)", () => {
  test("PrismaClient is a LogWriteClient", () => {
    expectTypeOf<PrismaClient>().toExtend<LogWriteClient>();
  });

  test("PrismaClient is a DisagreeClient", () => {
    expectTypeOf<PrismaClient>().toExtend<DisagreeClient>();
  });

  test("the transaction client is a LogWriteTx", () => {
    expectTypeOf<Prisma.TransactionClient>().toExtend<LogWriteTx>();
  });

  test("LogRow is a valid unchecked create input", () => {
    expectTypeOf<LogRow>().toExtend<Prisma.RecommendationLogUncheckedCreateInput>();
  });

  test("LogRow names every column the server sets, and only those", () => {
    expectTypeOf<keyof LogRow>().toEqualTypeOf<
      Exclude<
        keyof Prisma.RecommendationLogUncheckedCreateInput,
        "id" | "createdAt" | "disagreed" | "disagreedAt" | "disagreeReason"
      >
    >();
  });

  test("LoggedCategory is a Prisma JSON object", () => {
    expectTypeOf<LoggedCategory>().toExtend<Prisma.InputJsonObject>();
  });
});
