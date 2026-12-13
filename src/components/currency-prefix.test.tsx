// The price fields' persistent "$" (Vercel comment PgoXfkalOERL; Josh,
// 2026-12-13): drawn beside the input, never in its value, hidden from the
// accessibility tree, not focusable.
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { parsePriceCents } from "@/lib/evaluation/result-params";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { CurrencyPrefix, withoutTypedSign } from "./currency-prefix";
import { CurrencyProvider } from "./currency-provider";

function Field() {
  const [price, setPrice] = useState("");
  return (
    <CurrencyPrefix className="extra">
      <input
        aria-label="Your price"
        value={price}
        onChange={(event) => setPrice(event.target.value)}
      />
    </CurrencyPrefix>
  );
}

const field = () => screen.getByRole("textbox", { name: "Your price" });
const prefix = () =>
  field().parentElement!.querySelector(".mm-currency-prefix")!;

describe("CurrencyPrefix (PgoXfkalOERL)", () => {
  test("FORM_LABELS.pricePrefix is the dollar sign", () => {
    expect(FORM_LABELS.pricePrefix).toBe("$");
  });

  test('wraps the input and draws "$" after it, aria-hidden and not focusable', () => {
    render(<Field />);
    const wrapper = field().parentElement!;
    expect(wrapper).toHaveClass("mm-currency-field", "extra");
    expect(prefix()).toHaveTextContent(/^\$$/);
    expect(prefix()).toHaveAttribute("aria-hidden", "true");
    expect(prefix()).not.toHaveAttribute("tabindex");
    expect(prefix().previousElementSibling).toBe(field());
  });

  test("the sign stays while typing and never enters the value", () => {
    render(<Field />);
    fireEvent.change(field(), { target: { value: "74.99" } });
    expect(field()).toHaveValue("74.99");
    expect(prefix()).toHaveTextContent(/^\$$/);
  });

  test("the field's accessible name is its own label, without the sign", () => {
    render(<Field />);
    expect(field()).toHaveAccessibleName("Your price");
  });

  test.each([
    ["$5", "5"],
    [" $ 74.99", "74.99"],
    ["$1,234.50", "1,234.50"],
    ["74.99", "74.99"],
    ["5$", "5$"],
    ["", ""],
  ])("withoutTypedSign(%j) is %j: only a leading sign goes", (typed, shown) => {
    expect(withoutTypedSign(typed)).toBe(shown);
  });
});

// S2.9 T11 (AC-2; S2.9d16): the sign is the page's currency.
describe("CurrencyPrefix in CAD (S2.9 T11)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };

  test('under a CAD provider the sign is "CA$", aria-hidden, with data-currency="cad"', () => {
    render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <Field />
      </CurrencyProvider>,
    );
    expect(prefix()).toHaveTextContent(/^CA\$$/);
    expect(prefix()).toHaveAttribute("aria-hidden", "true");
    expect(field().parentElement).toHaveAttribute("data-currency", "cad");
    expect(field()).toHaveAccessibleName("Your price");
  });

  test("a USD provider renders exactly the markup with no provider", () => {
    const bare = render(<Field />);
    const before = bare.container.innerHTML;
    bare.unmount();
    const usd = render(
      <CurrencyProvider currency="usd" rate={RATE}>
        <Field />
      </CurrencyProvider>,
    );
    expect(usd.container.innerHTML).toBe(before);
    expect(field().parentElement).not.toHaveAttribute("data-currency");
  });

  test.each([
    ["cad", "CA$5", "5"],
    ["cad", "ca$ 74.99", "74.99"],
    ["cad", "$5", "5"],
    ["usd", "US$5", "5"],
    ["usd", "us$ 74.99", "74.99"],
    ["usd", "$5", "5"],
    ["usd", "CA5", "CA5"],
  ] as const)("in %s, withoutTypedSign(%j) is %j", (currency, typed, kept) => {
    expect(withoutTypedSign(typed, currency)).toBe(kept);
  });

  // Critique M2: the other currency's sign is never stripped, so the price
  // fails validation instead of being read in the field's currency.
  test.each([
    ["cad", "US$50"],
    ["cad", "us$ 50"],
    ["usd", "CA$50"],
    ["usd", "ca$ 50"],
  ] as const)(
    "in %s, a pasted %j keeps its sign and is invalid",
    (currency, typed) => {
      const kept = withoutTypedSign(typed, currency);
      expect(kept).toBe(typed.trimStart());
      expect(parsePriceCents(kept)).toBeNull();
    },
  );

  test("with no currency it is the USD field's rule", () => {
    expect(withoutTypedSign("US$5")).toBe("5");
    expect(withoutTypedSign("CA$5")).toBe("CA$5");
  });
});
