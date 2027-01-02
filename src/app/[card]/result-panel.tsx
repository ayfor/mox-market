// The streamed panel (S2.1d9, S2.1d18): awaits buildEvaluation, which never
// throws, and renders the pure ResultView. Keeping logic out of this async
// server component lets tests await it as a function. S13.1: it also reads
// the affiliate identifiers (server-only) and passes them to the view.
import {
  buildEvaluation,
  defaultEvaluationDeps,
  type EvaluationDeps,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { readRetailerConfig } from "@/lib/retailers/config";
import { ResultView } from "./result-view";

export async function ResultPanel({
  query,
  deps = defaultEvaluationDeps,
}: {
  query: EvaluationQuery;
  deps?: EvaluationDeps;
}) {
  const evaluation = await buildEvaluation(query, deps);
  return (
    <ResultView
      evaluation={evaluation}
      query={query}
      retailers={readRetailerConfig()}
    />
  );
}
