import "server-only";

// The stored rate's reader (S2.9d8): one parameterized SELECT on the bounded
// history pool (historyPrisma, S0.1d21), the newest row of a series on or
// before asOf. The date comes back as text from to_char, so no JavaScript
// Date or session TimeZone can shift it (S0.1d5). It reads only; it rejects
// on any failure, a missing table (42P01) included, and loadUsableRate turns
// that into `unavailable`. The client is imported on the first read, so
// importing this module reads no environment.
import type { RawQueryClientGetter } from "@/lib/price-history";
import type { RateReader, StoredRate } from "./load-rate";

interface RateRow {
  date: unknown;
  rate_e4: unknown;
}

/** A reader over `getClient`'s $queryRaw; warm once a query has answered. */
export function createRateReader(getClient: RawQueryClientGetter): RateReader {
  let warm = false;
  return Object.freeze({
    isWarm: () => warm,
    async latest(series: string, asOf: string): Promise<StoredRate | null> {
      const client = await getClient();
      const result =
        await client.$queryRaw`SELECT to_char("date", 'YYYY-MM-DD') AS "date", "rate_e4" FROM "reference_rates" WHERE "series" = ${series} AND "date" <= ${asOf}::date ORDER BY "reference_rates"."date" DESC LIMIT 1`;
      warm = true;
      if (!Array.isArray(result)) {
        throw new TypeError("reference rate read: result is not an array");
      }
      if (result.length === 0) return null;
      const row = result[0] as RateRow | null;
      if (row === null || typeof row !== "object") {
        throw new TypeError("reference rate read: row is not an object");
      }
      return { date: row.date, rateE4: row.rate_e4 };
    },
  });
}

/** The production reader, on historyPrisma. */
export const prismaRateReader: RateReader = createRateReader(() =>
  import("@/lib/prisma").then((m) => m.historyPrisma),
);
