// S6.1 /list phone targets (S2.5's 44 px rule; PR #41 review A11Y-5): the
// row's name link and a stale row's "Check again" link are 44 px tall on
// phones, like the remove and Undo buttons beside them.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { extractRules } from "../../../tests/helpers/site-footer-css";

const CSS = readFileSync(path.join(__dirname, "list.css"), "utf8");
const MOBILE = "@media (max-width: 767px)";

function phone(selector: string) {
  return extractRules(CSS)
    .filter(
      (r) =>
        r.atRules.join("|") === MOBILE &&
        r.selector.split(",").some((s) => s.trim() === selector),
    )
    .flatMap((r) => r.declarations)
    .reduce<Record<string, string>>(
      (all, d) => ({ ...all, [d.property]: d.value }),
      {},
    );
}

describe("list.css phone targets", () => {
  test.each([
    ".mm-list-remove",
    ".mm-list-undo",
    ".mm-list-name",
    ".mm-list-check-again",
  ])("%s is at least 44 px tall below 768 px", (selector) => {
    expect(phone(selector)["min-height"]).toBe("44px");
  });

  test.each([".mm-list-name", ".mm-list-check-again"])(
    "%s centres its text in the taller box",
    (selector) => {
      expect(phone(selector).display).toBe("inline-flex");
      expect(phone(selector)["align-items"]).toBe("center");
    },
  );
});
