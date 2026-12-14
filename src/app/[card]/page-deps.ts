import "server-only";

// The result page's evaluation deps (S7.1d11): the shipped ones, the
// request's rate read (S2.9) and the shared, cached named lookup, so the
// page and generateMetadata make one named call per request and at most one
// per card name per hour. The prints search stays uncached, so every price
// the engine and the panel read is as fresh as before (S7.1d12). Its own
// module: a page file may export only Next's page fields.
import {
  defaultEvaluationDeps,
  type EvaluationDeps,
} from "@/lib/evaluation/build-evaluation";
import { namedLookup } from "@/lib/scryfall-named-cache";
import { requestRate } from "../currency-rate";

export const pageEvaluationDeps: EvaluationDeps = Object.freeze({
  ...defaultEvaluationDeps,
  scryfall: Object.freeze({
    getCardByName: (name: string) => namedLookup(name),
    getAllPrintings: defaultEvaluationDeps.scryfall.getAllPrintings,
  }),
  rate: requestRate,
});
