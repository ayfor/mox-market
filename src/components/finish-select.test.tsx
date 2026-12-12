// T11 (AC-4, AC-9, AC-11): FinishSelect offers exactly the printing's
// offered finishes by FINISH_LABELS, never Etched; its value is the requested
// finish even when not offered; with nothing offered it is disabled; arrow
// keys never commit.
import {
  FINISH_LABELS,
  UI_COPY,
  type ShownFinish,
} from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { FinishSelect } from "./finish-select";

function renderSelect(options: readonly ShownFinish[], value: ShownFinish) {
  const onCommit = vi.fn();
  render(<FinishSelect options={options} value={value} onCommit={onCommit} />);
  return onCommit;
}

const button = () =>
  screen.getByRole("button", { name: new RegExp(`^${UI_COPY.finishLabel}`) });
const key = (k: string) =>
  act(async () => {
    fireEvent.keyDown(document.activeElement!, { key: k });
  });
const optionTexts = async () => {
  button().focus();
  await key("ArrowDown");
  return screen.getAllByRole("option").map((o) => o.textContent);
};

describe("FinishSelect (T11, AC-4, AC-9, AC-11)", () => {
  test("a button named by the finish label, showing the value's name", () => {
    renderSelect(["normal", "foil"], "normal");
    // aria-labelledby is the label, then the button itself, so browsers
    // read "Finish Normal"; jsdom's name computation stops at the label.
    const label = screen.getByText(UI_COPY.finishLabel);
    expect(button().getAttribute("aria-labelledby")?.split(" ")).toEqual([
      label.id,
      button().id,
    ]);
    expect(button()).toHaveAccessibleName(
      new RegExp(`^${UI_COPY.finishLabel}`),
    );
    expect(button()).toHaveTextContent(FINISH_LABELS.normal);
  });

  test.each<[readonly ShownFinish[], string[]]>([
    [
      ["normal", "foil"],
      ["Normal", "Foil"],
    ],
    [["foil"], ["Foil"]],
    [["normal"], ["Normal"]],
  ])("offered %j → options %j, never Etched", async (offered, labels) => {
    renderSelect(offered, offered[0]);
    const texts = await optionTexts();
    expect(texts).toEqual(labels);
    expect(texts).not.toContain("Etched");
    expect(document.body).not.toHaveTextContent(/etched/i);
  });

  test("an etched entry forced in by a cast never renders", async () => {
    renderSelect(["normal", "etched" as ShownFinish, "foil"], "normal");
    expect(await optionTexts()).toEqual(["Normal", "Foil"]);
    expect(document.body).not.toHaveTextContent(/etched/i);
  });

  test("AC-9: value Normal on a foil-only printing; one option, Foil, none selected", async () => {
    renderSelect(["foil"], "normal");
    expect(button()).toHaveTextContent("Normal");
    expect(await optionTexts()).toEqual(["Foil"]);
    expect(screen.getByRole("option", { name: "Foil" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  test("with no offered finish the button is disabled", () => {
    const onCommit = renderSelect([], "normal");
    expect(button()).toBeDisabled();
    fireEvent.click(button());
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("three ArrowDown presses commit 0 times; Enter commits once", async () => {
    const onCommit = renderSelect(["normal", "foil"], "normal");
    button().focus();
    await key("ArrowDown");
    for (let i = 0; i < 3; i += 1) await key("ArrowDown");
    expect(onCommit).not.toHaveBeenCalled();
    await key("Enter");
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("foil");
  });

  test("a click commits once", async () => {
    const onCommit = renderSelect(["normal", "foil"], "normal");
    await act(async () => {
      fireEvent.click(button());
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: "Foil" }));
    });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("foil");
  });
});

// S2.5 T10 (AC-9, S2.5d8): the finish toggles CSS shows below 768 px. One
// toggle per offered finish in FINISH order, aria-pressed on the value; in
// the S2.3 AC-9 state the requested finish is pressed and disabled; a click
// (Enter and Space are native clicks) commits, arrow keys never do, and the
// pressed toggle commits nothing. Never Etched.
describe("the finish toggles (S2.5 T10, AC-9)", () => {
  const group = () => screen.getByRole("group", { name: UI_COPY.finishLabel });
  const toggle = (name: string) =>
    Array.from(group().querySelectorAll("button")).find(
      (b) => b.textContent === name,
    )!;

  test('a group named Finish: "Normal" pressed and "Foil" not, for normal and foil offered', () => {
    renderSelect(["normal", "foil"], "normal");
    const buttons = [...group().querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Normal", "Foil"]);
    expect(toggle("Normal")).toHaveAttribute("aria-pressed", "true");
    expect(toggle("Foil")).toHaveAttribute("aria-pressed", "false");
    for (const b of buttons) {
      expect(b).toHaveAttribute("type", "button");
      expect(b).toBeEnabled();
    }
  });

  test('the AC-9 state: only foil offered, normal requested → "Normal" pressed and disabled, "Foil" enabled and not pressed', () => {
    renderSelect(["foil"], "normal");
    const buttons = [...group().querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Normal", "Foil"]);
    expect(toggle("Normal")).toHaveAttribute("aria-pressed", "true");
    expect(toggle("Normal")).toBeDisabled();
    expect(toggle("Foil")).toHaveAttribute("aria-pressed", "false");
    expect(toggle("Foil")).toBeEnabled();
  });

  test('only foil offered with foil requested → "Foil" alone; never Etched', () => {
    renderSelect(["foil"], "foil");
    expect(
      [...group().querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["Foil"]);
    expect(group()).not.toHaveTextContent(/etched/i);
  });

  test("a click on Foil commits foil once", () => {
    const onCommit = renderSelect(["normal", "foil"], "normal");
    fireEvent.click(toggle("Foil"));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("foil");
  });

  test.each(["Enter", " "])(
    "%j on a focused Foil commits once (a native button click)",
    async (k) => {
      const onCommit = renderSelect(["normal", "foil"], "normal");
      toggle("Foil").focus();
      expect(document.activeElement).toBe(toggle("Foil"));
      // jsdom does not synthesise the click a browser fires for Enter or
      // Space on a button, so the test fires it as the browser would.
      await key(k);
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.click(document.activeElement!);
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith("foil");
    },
  );

  test("arrow keys on a toggle commit 0 times", async () => {
    const onCommit = renderSelect(["normal", "foil"], "normal");
    toggle("Normal").focus();
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      await key(k);
    }
    toggle("Foil").focus();
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      await key(k);
    }
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("a click on the pressed toggle commits 0 times; a disabled one too", () => {
    const onCommit = renderSelect(["normal", "foil"], "normal");
    fireEvent.click(toggle("Normal"));
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("the disabled AC-9 toggle commits nothing when clicked", () => {
    const onCommit = renderSelect(["foil"], "normal");
    fireEvent.click(toggle("Normal"));
    expect(onCommit).not.toHaveBeenCalled();
  });
});
