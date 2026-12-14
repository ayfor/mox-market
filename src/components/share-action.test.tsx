// S7.1 T7 (AC-4, AC-2; S7.1d5, S7.1d6): the clipboard success path, T8
// (AC-4; S7.1d5): the refusal paths, and T9 (AC-9, AC-1; S7.1d4): every
// string from SHARE_COPY and the same markup on the server and on the
// first client render, so hydration changes nothing.
import { SHARE_COPY } from "@/lib/copy/share";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ResultActions } from "./result-actions";
import { ShareAction } from "./share-action";

const HREF =
  "/Esper%20Sentinel?price=74.99&cur=usd&finish=normal&printing=f3537373-ef54-4578-9d05-6216420ee349";
const absolute = () => `${window.location.origin}${HREF}`;

function setClipboard(value: unknown) {
  Object.defineProperty(window.navigator, "clipboard", {
    value,
    configurable: true,
  });
}

const renderShare = () =>
  render(
    <ResultActions>
      <ShareAction href={HREF} />
    </ResultActions>,
  );
const shareButton = () =>
  screen.getByRole("button", { name: SHARE_COPY.button });

beforeEach(() => {
  // Proves the link never comes from location.href.
  window.history.pushState({}, "", "/somewhere-else?price=1");
});
afterEach(() => {
  setClipboard(undefined);
  vi.useRealTimers();
  window.history.pushState({}, "", "/");
});

describe("clipboard success (S7.1 T7, AC-4)", () => {
  test("the status region exists, empty, before any press", () => {
    renderShare();
    const regions = screen.getAllByRole("status");
    expect(regions).toHaveLength(1);
    expect(regions[0].textContent).toBe("");
  });

  test("the status region and the field carry the row's shared classes, so the row orders them after every button (critique S71-LAYOUT-2)", async () => {
    setClipboard(undefined);
    renderShare();
    expect(screen.getByRole("status")).toHaveClass("mm-rec-action-status");
    expect(screen.getByRole("status").parentElement).toHaveClass(
      "mm-rec-action",
    );
    await act(async () => fireEvent.click(shareButton()));
    expect(
      screen.getByLabelText(SHARE_COPY.manualLabel).parentElement,
    ).toHaveClass("mm-rec-action-panel");
  });

  test("writes the canonical absolute URL once, announces Link copied., keeps focus on Share and shows no field", async () => {
    const writeText = vi.fn(async () => {});
    setClipboard({ writeText });
    renderShare();
    shareButton().focus();
    await act(async () => fireEvent.click(shareButton()));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(absolute());
    const regions = screen.getAllByRole("status");
    expect(regions).toHaveLength(1);
    expect(regions[0].textContent).toBe(SHARE_COPY.copied);
    expect(document.activeElement).toBe(shareButton());
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("the confirmation is not timed: still shown ten minutes later", async () => {
    vi.useFakeTimers();
    setClipboard({ writeText: vi.fn(async () => {}) });
    renderShare();
    await act(async () => fireEvent.click(shareButton()));
    await act(async () => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    expect(screen.getByRole("status").textContent).toBe(SHARE_COPY.copied);
  });

  test("a second press clears the region before the write, then announces again", async () => {
    const seen: string[] = [];
    const writeText = vi.fn(async () => {
      seen.push(screen.getByRole("status").textContent ?? "");
    });
    setClipboard({ writeText });
    renderShare();
    await act(async () => fireEvent.click(shareButton()));
    await act(async () => fireEvent.click(shareButton()));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(seen).toEqual(["", ""]);
    expect(screen.getByRole("status").textContent).toBe(SHARE_COPY.copied);
  });
});

describe("clipboard refusal (S7.1 T8, AC-4)", () => {
  test.each([
    [
      "(a) writeText rejects",
      () => ({
        writeText: vi.fn(async () => {
          throw new DOMException("denied", "NotAllowedError");
        }),
      }),
    ],
    ["(b) no navigator.clipboard", () => undefined],
  ])(
    "%s: a read-only field labelled Copy this link, holding the URL, focused and fully selected",
    async (_name, clipboard) => {
      const value = clipboard();
      setClipboard(value);
      renderShare();
      await act(async () => fireEvent.click(shareButton()));
      const field = screen.getByLabelText(SHARE_COPY.manualLabel);
      expect(field).toBeInstanceOf(HTMLInputElement);
      const input = field as HTMLInputElement;
      expect(input.readOnly).toBe(true);
      expect(input.value).toBe(absolute());
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(absolute().length);
      expect(screen.getByRole("status").textContent).toBe("");
      if (value !== undefined) {
        expect(value.writeText).toHaveBeenCalledOnce();
      }
    },
  );

  test("(c) a second refused press, after focus moved away, focuses and selects the field again (critique S71-A11Y-1)", async () => {
    setClipboard(undefined);
    renderShare();
    await act(async () => fireEvent.click(shareButton()));
    const input = screen.getByLabelText(
      SHARE_COPY.manualLabel,
    ) as HTMLInputElement;
    // Away: focus back on Share, the selection collapsed.
    shareButton().focus();
    input.setSelectionRange(0, 0);
    expect(document.activeElement).toBe(shareButton());
    await act(async () => fireEvent.click(shareButton()));
    expect(screen.getByLabelText(SHARE_COPY.manualLabel)).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(absolute().length);
  });

  test("a later successful press removes the field and shows Link copied.", async () => {
    setClipboard(undefined);
    renderShare();
    await act(async () => fireEvent.click(shareButton()));
    expect(screen.getByLabelText(SHARE_COPY.manualLabel)).toBeInTheDocument();
    setClipboard({ writeText: vi.fn(async () => {}) });
    await act(async () => fireEvent.click(shareButton()));
    expect(screen.queryByLabelText(SHARE_COPY.manualLabel)).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(SHARE_COPY.copied);
  });
});

/** String literals a user could see, read from the AST. */
function shownLiterals(file: string): string[] {
  const source = readFileSync(path.join(__dirname, file), "utf8");
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isJsxText(node) && node.text.trim() !== "") found.push(node.text);
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      !(ts.isExpressionStatement(node.parent) && node.text === "use client") &&
      // Class names, element types, roles and typeof tags: lower-case
      // tokens; the empty status is "".
      !/^([a-z][a-z-]*)?$/.test(node.text)
    ) {
      found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("strings and hydration (S7.1 T9)", () => {
  test.each(["share-action.tsx", "result-actions.tsx"])(
    "%s holds no JSX text and no string literal shown to a user",
    (file) => {
      expect(shownLiterals(file)).toEqual([]);
    },
  );

  test("every visible string and accessible name comes from SHARE_COPY", async () => {
    setClipboard(undefined);
    renderShare();
    expect(shareButton().textContent).toBe(SHARE_COPY.button);
    await act(async () => fireEvent.click(shareButton()));
    expect(screen.getByText(SHARE_COPY.manualLabel).tagName.toLowerCase()).toBe(
      "label",
    );
  });

  test("the server render equals the first client render: hydration reports nothing and changes no markup", async () => {
    const element = (
      <ResultActions>
        <ShareAction href={HREF} />
      </ResultActions>
    );
    const html = renderToString(element);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation((...args) => errors.push(args));
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, element, {
        onRecoverableError: (error) => errors.push(error),
      });
    });
    expect(errors).toEqual([]);
    expect(container.innerHTML).toBe(html);
    consoleError.mockRestore();
    act(() => root?.unmount());
    container.remove();
  });
});
