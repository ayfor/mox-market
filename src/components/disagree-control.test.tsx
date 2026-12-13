// S5.2 T8 (AC-6, AC-4's copy), T9 (AC-7) and T16 (AC-6, F2 no-shift; S5.2d10,
// Deviation 10): the Disagree control under a real RecommendationLogger. It
// shows only when the log answered a row id; it reserves its line while the
// log is in flight; it opens inline, submits once, and shows the ruled copy.
// The field label and the submit are held for Josh (Deviation 1), so these
// tests inject stand-ins through formCopy; with the shipped DISAGREE_FORM_COPY
// the control renders nothing.
import { submitMarkerKey } from "@/lib/entry-submit";
import type {
  DisagreeResult,
  LogRequest,
  LogResult,
} from "@/lib/recommendation-log/types";
import { DISAGREE_FORM_COPY, UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import ts from "typescript";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { DisagreeControl, type DisagreeAction } from "./disagree-control";
import {
  RecommendationLogger,
  useLogState,
  type LogAction,
} from "./recommendation-logger";
import { ResultNavigationProvider } from "./result-navigation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const HREF = "/Esper%20Sentinel?price=74.99";
const REQUEST: LogRequest = {
  card: "Esper Sentinel",
  askingPriceCents: 7499,
  finish: "normal",
  finishFromUrl: false,
  printing: null,
};
/** Test stand-ins for the two held strings (Deviation 1), not product copy. */
const FORM = Object.freeze({
  fieldLabel: "FIELD_FIXTURE",
  submit: "SUBMIT_FIXTURE",
});
const PROMPT = UI_COPY.disagreePrompt;
const THANKS = UI_COPY.disagreeThanks;
const RATE_LIMITED = UI_COPY.disagreeRateLimited;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", HREF);
});

const settle = () => act(async () => {});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function StateProbe() {
  return <output aria-label="log state">{useLogState()}</output>;
}

/** An ok panel's reason line and the control, as OkView places them. */
function Panel({
  action,
  formCopy = FORM,
}: {
  action: DisagreeAction;
  formCopy?: typeof FORM | typeof DISAGREE_FORM_COPY;
}) {
  return (
    <section aria-label="panel">
      <p className="mm-rec-reason">Reason.</p>
      <DisagreeControl action={action} formCopy={formCopy} />
      <p className="mm-rec-disclaimer">Disclaimer.</p>
      <StateProbe />
    </section>
  );
}

function renderLogged(
  log: LogAction,
  disagree: DisagreeAction = vi.fn(async () => ({ status: "ok" }) as const),
  {
    marker = true,
    formCopy,
  }: {
    marker?: boolean;
    formCopy?: typeof FORM | typeof DISAGREE_FORM_COPY;
  } = {},
) {
  if (marker) window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
  return render(
    <ResultNavigationProvider>
      <RecommendationLogger request={REQUEST} action={log}>
        <Panel action={disagree} formCopy={formCopy} />
      </RecommendationLogger>
    </ResultNavigationProvider>,
  );
}

const withRow = async (): Promise<LogResult> => ({ rowId: "r" });
const slot = (c: HTMLElement) => c.querySelector("[data-disagree-slot]");

async function openForm(disagree: DisagreeAction) {
  const view = renderLogged(withRow, disagree);
  await settle();
  fireEvent.click(screen.getByRole("button", { name: PROMPT }));
  return view;
}

describe("the control (T8, AC-6)", () => {
  test("(a) with a row id, the trigger is inside the slot, the reason line's next sibling", async () => {
    const { container } = renderLogged(withRow);
    await settle();
    const trigger = screen.getByRole("button", { name: PROMPT });
    const s = slot(container);
    expect(s?.contains(trigger)).toBe(true);
    expect(container.querySelector(".mm-rec-reason")?.nextElementSibling).toBe(
      s,
    );
  });

  test("(b) a click opens an inline field (maxLength 200, focused) and an enabled submit; no dialog", async () => {
    await openForm(vi.fn());
    const field = screen.getByRole("textbox", { name: FORM.fieldLabel });
    expect(field).toHaveAttribute("maxLength", "200");
    expect(field).toHaveFocus();
    expect(screen.getByRole("button", { name: FORM.submit })).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("(c) submit sends once with the row id and reason; pending disables the submit and shows one indicator", async () => {
    const pending = deferred<DisagreeResult>();
    const action = vi.fn(() => pending.promise);
    const { container } = await openForm(action);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "too high" },
    });
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    await settle();
    expect(action).toHaveBeenCalledExactlyOnceWith({
      rowId: "r",
      reason: "too high",
    });
    const submit = screen.getByRole("button", { name: FORM.submit });
    expect(submit).toBeDisabled();
    expect(
      slot(container)?.querySelectorAll("[data-loading-indicator]"),
    ).toHaveLength(1);
    fireEvent.click(submit);
    fireEvent.submit(submit.closest("form")!);
    await settle();
    expect(action).toHaveBeenCalledOnce();
    await act(async () => pending.resolve({ status: "ok" }));
  });

  async function resolvedWith(result: DisagreeResult) {
    const view = await openForm(vi.fn(async () => result));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "too high" },
    });
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    await settle();
    return view;
  }

  test("(d) ok: one status with exactly THANKS, the trigger disabled, the field gone", async () => {
    await resolvedWith({ status: "ok" });
    const statuses = screen
      .getAllByRole("status")
      .filter((s) => s.tagName === "P");
    expect(statuses).toHaveLength(1);
    expect(statuses[0].textContent).toBe(THANKS);
    expect(screen.getByRole("button", { name: PROMPT })).toBeDisabled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("(e) not_found renders exactly what ok renders", async () => {
    const ok = await resolvedWith({ status: "ok" });
    const okHtml = slot(ok.container)?.innerHTML;
    ok.unmount();
    window.sessionStorage.clear();
    const nf = await resolvedWith({ status: "not_found" });
    expect(slot(nf.container)?.innerHTML).toBe(okHtml);
  });

  test("(f) rate_limited: exactly RATE_LIMITED, no THANKS, the field keeps its text, the submit enabled", async () => {
    await resolvedWith({ status: "rate_limited" });
    expect(screen.getByText(RATE_LIMITED).textContent).toBe(RATE_LIMITED);
    expect(screen.getByText(RATE_LIMITED)).toHaveAttribute("role", "status");
    expect(screen.queryByText(THANKS)).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("too high");
    expect(screen.getByRole("button", { name: FORM.submit })).toBeEnabled();
  });

  // PR #34 review (S52-IAC-3): after the form unmounts, focus lands on the
  // status line inside the control, not on <body>.
  test.each([["ok"], ["not_found"]] as const)(
    "(d2) %s: focus moves from the submit to the status line",
    async (status) => {
      const { container } = await openForm(vi.fn(async () => ({ status })));
      const submit = screen.getByRole("button", { name: FORM.submit });
      submit.focus();
      fireEvent.click(submit);
      await settle();
      expect(document.activeElement).not.toBe(document.body);
      expect(slot(container)?.contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.textContent).toBe(THANKS);
    },
  );

  // S52-IAC-4: one live region exists before any text is put in it, and the
  // same node carries every message; a repeat rate limit clears and refills it.
  test("(f2) the status region exists, empty, before submit and is the same node after", async () => {
    let calls = 0;
    const { container } = await openForm(
      vi.fn(async () => {
        calls++;
        return { status: "rate_limited" } as const;
      }),
    );
    const region = slot(container)?.querySelector("p[role=status]");
    expect(region).not.toBeNull();
    expect(region?.textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    await settle();
    expect(slot(container)?.querySelector("p[role=status]")).toBe(region);
    expect(region?.textContent).toBe(RATE_LIMITED);
    // A second submit: the region empties while pending, then refills.
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    expect(region?.textContent).toBe("");
    await settle();
    expect(calls).toBe(2);
    expect(slot(container)?.querySelector("p[role=status]")).toBe(region);
    expect(region?.textContent).toBe(RATE_LIMITED);
  });

  test("(g) a rejected action reopens the form with its text, the submit enabled, no status text", async () => {
    const { container } = await openForm(
      vi.fn(() => Promise.reject(new Error("network"))),
    );
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "too high" },
    });
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    await settle();
    expect(screen.getByRole("textbox")).toHaveValue("too high");
    expect(screen.getByRole("button", { name: FORM.submit })).toBeEnabled();
    expect(slot(container)?.querySelector("[role=status]")?.textContent).toBe(
      "",
    );
  });

  test('(h) an empty submit sends reason ""', async () => {
    const action = vi.fn(async () => ({ status: "ok" }) as const);
    await openForm(action);
    fireEvent.click(screen.getByRole("button", { name: FORM.submit }));
    await settle();
    expect(action).toHaveBeenCalledWith({ rowId: "r", reason: "" });
  });

  test("(i) every visible string comes from UI_COPY or the form copy; disagree-control.tsx holds no literal text", async () => {
    const view = await resolvedWith({ status: "rate_limited" });
    const texts = [...slot(view.container)!.querySelectorAll("*")]
      .flatMap((el) => [...el.childNodes])
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent?.trim())
      .filter(Boolean);
    const allowed = new Set<string>([
      ...Object.values(UI_COPY),
      FORM.fieldLabel,
      FORM.submit,
    ]);
    expect(texts.length).toBeGreaterThan(2);
    for (const text of texts) expect(allowed.has(text!), text).toBe(true);
    const source = readFileSync(
      path.join(__dirname, "disagree-control.tsx"),
      "utf8",
    );
    // JSX text between tags: none, every child is an expression.
    const sf = ts.createSourceFile(
      "disagree-control.tsx",
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const jsxText: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node) && node.text.trim() !== "") {
        jsxText.push(node.text.trim());
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(jsxText).toEqual([]);
  });

  // PR #34 review (S52-IAC-1): the marker is set before render, so the log
  // is triggered and answers a row id; only the held-copy gate can hide the
  // control. The same render with stand-in copy shows it (the control case).
  test.each([
    ["the shipped held copy (Deviation 1)", false, DISAGREE_FORM_COPY],
    ["stand-in copy (control case)", true, FORM],
  ] as const)(
    "with %s, a logged row shows the control: %s",
    async (_n, shown, formCopy) => {
      const { container } = renderLogged(withRow, undefined, { formCopy });
      await settle();
      expect(
        screen.getByRole("status", { name: "log state" }),
      ).toHaveTextContent("logged");
      expect(slot(container) !== null).toBe(shown);
      expect(screen.queryByRole("button", { name: /disagree/i }) !== null).toBe(
        shown,
      );
    },
  );
});

describe("AC-7: no row id, no control (T9)", () => {
  test.each([
    ["{ rowId: null }", async () => ({ rowId: null })],
    ["a rejected log", () => Promise.reject(new Error("network"))],
  ])("%s → no Disagree button and no slot once settled", async (_n, log) => {
    const { container } = renderLogged(log as LogAction);
    await settle();
    expect(screen.queryByRole("button", { name: /disagree/i })).toBeNull();
    expect(slot(container)).toBeNull();
  });

  test("a never-settling log → no Disagree button (the slot stays reserved and empty)", async () => {
    const { container } = renderLogged(() => new Promise<LogResult>(() => {}));
    await settle();
    expect(screen.queryByRole("button", { name: /disagree/i })).toBeNull();
    expect(slot(container)?.getAttribute("aria-hidden")).toBe("true");
    expect(slot(container)?.childElementCount).toBe(0);
  });

  test("no trigger (reload, shared link): no slot ever", async () => {
    const { container } = renderLogged(withRow, undefined, { marker: false });
    await settle();
    expect(slot(container)).toBeNull();
  });

  test("outside a logger: nothing", () => {
    const { container } = render(<Panel action={vi.fn()} />);
    expect(slot(container)).toBeNull();
  });
});

describe("no layout shift on success (T16)", () => {
  test("before the log answers the slot is pending; a row id fills the same element; null removes it", async () => {
    const answer = deferred<LogResult>();
    const { container } = renderLogged(() => answer.promise);
    // Under act() this cannot tell a layout effect from a plain one; the
    // flushSync test below does (S52-IAC-2).
    expect(screen.getByRole("status", { name: "log state" })).toHaveTextContent(
      "pending",
    );
    const pendingSlot = container.querySelector(
      '[data-disagree-slot][data-state="pending"]',
    );
    expect(pendingSlot).not.toBeNull();
    await act(async () => answer.resolve({ rowId: "r" }));
    expect(slot(container)).toBe(pendingSlot);
    expect(pendingSlot?.getAttribute("data-state")).toBe("ready");
    expect(pendingSlot?.querySelector("button")?.textContent).toBe(PROMPT);
  });

  // PR #34 review (S52-IAC-2): RTL's render() runs inside act(), which also
  // flushes passive effects, so it cannot tell a layout effect from a plain
  // effect. A flushSync mount outside act() can: a layout effect's update is
  // committed before flushSync returns (before the browser could paint), while
  // a passive effect's update is not.
  test("the pending slot is committed in the mount's own synchronous pass (before paint)", async () => {
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    const host = document.createElement("div");
    document.body.append(host);
    const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const wasAct = g.IS_REACT_ACT_ENVIRONMENT;
    g.IS_REACT_ACT_ENVIRONMENT = false;
    const root = createRoot(host);
    try {
      flushSync(() =>
        root.render(
          <ResultNavigationProvider>
            <RecommendationLogger
              request={REQUEST}
              action={() => new Promise<LogResult>(() => {})}
            >
              <Panel action={vi.fn()} />
            </RecommendationLogger>
          </ResultNavigationProvider>,
        ),
      );
      expect(
        host.querySelector('[data-disagree-slot][data-state="pending"]'),
      ).not.toBeNull();
    } finally {
      root.unmount();
      host.remove();
      g.IS_REACT_ACT_ENVIRONMENT = wasAct;
    }
  });

  test("{ rowId: null } after pending removes the slot", async () => {
    const answer = deferred<LogResult>();
    const { container } = renderLogged(() => answer.promise);
    expect(slot(container)).not.toBeNull();
    await act(async () => answer.resolve({ rowId: null }));
    expect(slot(container)).toBeNull();
    expect(screen.getByRole("status", { name: "log state" })).toHaveTextContent(
      "unlogged",
    );
  });
});
