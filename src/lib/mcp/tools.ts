import "server-only";

// F12's two tools (S12.1; AC-3 to AC-10), thin adapters over code the site
// already runs: evaluate_price over buildEvaluation(), find_printings over
// the lookup shared with GET /api/cards/printings. Each handler spends the
// call budget first (AC-10), then guards its input with the result route's
// own guard (S12.1d11), then calls the adapter with MCP_MAX_QUEUE_MS and the
// request's abort signal (AC-9), and never throws (S12.1d13). Nothing here
// writes: no Prisma, no cookie, no recommendation log (AC-8).
import { MCP_COPY } from "@/lib/copy/mcp";
import { buildEvaluation } from "@/lib/evaluation/build-evaluation";
import { MCP_MAX_QUEUE_MS } from "@/lib/evaluation/consts";
import {
  parseCardParam,
  parseResultParams,
  type ResultParams,
  type ResultSearchParams,
} from "@/lib/evaluation/result-params";
import {
  loadPrintingChoices,
  type PrintingChoice,
} from "@/lib/printing-choices";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import type { RequestLimits } from "@/lib/scryfall";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { MCP_TOOL_NAMES } from "./consts";
import type { McpDeps } from "./deps";
import {
  okResult,
  statusErrorText,
  type EvaluatePriceOutput,
} from "./map-evaluation";

/** The parts of the SDK's handler context the tools read. */
export interface ToolCallContext {
  readonly mcpReq: { readonly signal: AbortSignal };
  readonly http?: { readonly req?: Request };
}

/** A tool's answer: structured content and one text block, or an error result. */
export type ToolAnswer<T> =
  | {
      content: [{ type: "text"; text: string }];
      structuredContent: T;
      isError?: false;
    }
  | { content: [{ type: "text"; text: string }]; isError: true };

const errorResult = (text: string): ToolAnswer<never> => ({
  content: [{ type: "text", text }],
  isError: true,
});

/**
 * Both tools are read-only, and both call Scryfall live, an external service:
 * an open world in the spec's terms (S12.1d14, review P3).
 */
const ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  openWorldHint: true,
});

const FINISHES = ["normal", "foil"] as const;
const CURRENCIES = ["usd", "cad"] as const;

export const evaluatePriceInput = z.object({
  card: z.string().describe(MCP_COPY.fields.card),
  price: z.number().describe(MCP_COPY.fields.price),
  currency: z.enum(CURRENCIES).optional().describe(MCP_COPY.fields.currency),
  finish: z.enum(FINISHES).optional().describe(MCP_COPY.fields.finish),
  printing: z.string().optional().describe(MCP_COPY.fields.printing),
});
export type EvaluatePriceArgs = z.infer<typeof evaluatePriceInput>;

export const evaluatePriceOutput = z.object({
  recommendation: z.enum(["buy", "fair", "wait", "insufficient_data"]),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  reason: z.string(),
  notices: z.array(z.string()),
  printing: z.object({
    id: z.string(),
    name: z.string(),
    setName: z.string(),
    setCode: z.string(),
    collectorNumber: z.string(),
    finish: z.enum(["normal", "foil", "etched"]),
  }),
  currency: z.enum(CURRENCIES),
  askingAmountCents: z.number().int(),
  askingPriceCents: z.number().int(),
  marketPriceCents: z.number().int().nullable(),
  deltaPct: z.number().nullable(),
  history: z.object({
    snapshotCount: z.number().int(),
    newestSnapshotDate: z.string().nullable(),
  }),
  source: z.string(),
  disclaimer: z.string(),
  url: z.string(),
});

export const findPrintingsInput = z.object({
  card: z.string().describe(MCP_COPY.fields.findCard),
});
export type FindPrintingsArgs = z.infer<typeof findPrintingsInput>;

export const findPrintingsOutput = z.object({
  printings: z.array(
    z.object({
      id: z.string(),
      setName: z.string(),
      setCode: z.string(),
      collectorNumber: z.string(),
      label: z.string(),
    }),
  ),
});

/**
 * The call's Scryfall limits (S12.1d6): MCP_MAX_QUEUE_MS, and a signal that
 * aborts with the MCP request's cancellation or the HTTP request's.
 */
export function limitsOf(ctx: ToolCallContext): RequestLimits {
  const signals = [ctx.mcpReq.signal, ctx.http?.req?.signal].filter(
    (signal): signal is AbortSignal => signal !== undefined,
  );
  return { maxQueueMs: MCP_MAX_QUEUE_MS, signal: AbortSignal.any(signals) };
}

/** The result route's guard over the tool's arguments (S12.1d11). */
function guard(card: string, search: ResultSearchParams): ResultParams {
  return parseResultParams(encodeURIComponent(card), search, null);
}

export async function evaluatePrice(
  args: EvaluatePriceArgs,
  ctx: ToolCallContext,
  deps: McpDeps,
): Promise<ToolAnswer<EvaluatePriceOutput>> {
  try {
    if (!deps.budget.take()) return errorResult(MCP_COPY.rateLimited);

    // A name the route's card guard refuses: the page answers Next's 404,
    // with no message, so the miss string stands in (Deviation 4).
    const card = parseCardParam(args.card);
    if (card === null) return errorResult(UI_COPY.cardNotFound);
    const search = {
      price: String(args.price),
      finish: args.finish,
      cur: args.currency,
    };
    const parsed = guard(card, { ...search, printing: args.printing });
    if (parsed.kind !== "ok") {
      // Only the printing failed: the validation string names the price, so
      // the printing line follows it (Deviation 4).
      const printingOnly =
        args.printing !== undefined && guard(card, search).kind === "ok";
      return errorResult(
        printingOnly
          ? `${UI_COPY.validationError}\n${MCP_COPY.printingHint}`
          : UI_COPY.validationError,
      );
    }

    const evaluation = await buildEvaluation(
      {
        card: parsed.card,
        askingPriceCents: parsed.askingPriceCents,
        finish: parsed.finish,
        finishFromUrl: parsed.finishFromUrl,
        printing: parsed.printing,
        currency: {
          price: parsed.priceCurrency,
          display: parsed.displayCurrency,
        },
      },
      deps.evaluation(limitsOf(ctx)),
    );
    if (evaluation.status !== "ok") {
      return errorResult(statusErrorText(evaluation.status));
    }
    const { structuredContent, text } = okResult(evaluation, card);
    return { content: [{ type: "text", text }], structuredContent };
  } catch (error) {
    deps.log("mcp_tool_failed", error);
    return errorResult(UI_COPY.errorPanel);
  }
}

export async function findPrintings(
  args: FindPrintingsArgs,
  ctx: ToolCallContext,
  deps: McpDeps,
): Promise<ToolAnswer<{ printings: PrintingChoice[] }>> {
  try {
    if (!deps.budget.take()) return errorResult(MCP_COPY.rateLimited);
    const name = parseCardParam(args.card);
    if (name === null) return errorResult(UI_COPY.cardNotFound);

    const result = await loadPrintingChoices(
      name,
      limitsOf(ctx),
      deps.printings,
    );
    switch (result.status) {
      case "not_found":
        return errorResult(UI_COPY.cardNotFound);
      case "upstream":
        deps.log("mcp_printings_failed", result.error);
        return errorResult(UI_COPY.errorPanel);
      case "ok": {
        const text = result.data
          .map((choice) => `${choice.label}: ${choice.id}`)
          .join("\n");
        return {
          content: [{ type: "text", text }],
          structuredContent: { printings: result.data },
        };
      }
    }
  } catch (error) {
    deps.log("mcp_tool_failed", error);
    return errorResult(UI_COPY.errorPanel);
  }
}

/** Registers both tools on one server, in tools/list order (AC-1). */
export function registerTools(server: McpServer, deps: McpDeps): void {
  server.registerTool(
    MCP_TOOL_NAMES.evaluatePrice,
    {
      title: MCP_COPY.evaluatePriceTitle,
      description: MCP_COPY.evaluatePriceDescription,
      inputSchema: evaluatePriceInput,
      outputSchema: evaluatePriceOutput,
      annotations: ANNOTATIONS,
    },
    (args, ctx) => evaluatePrice(args, ctx, deps),
  );
  server.registerTool(
    MCP_TOOL_NAMES.findPrintings,
    {
      title: MCP_COPY.findPrintingsTitle,
      description: MCP_COPY.findPrintingsDescription,
      inputSchema: findPrintingsInput,
      outputSchema: findPrintingsOutput,
      annotations: ANNOTATIONS,
    },
    (args, ctx) => findPrintings(args, ctx, deps),
  );
}
