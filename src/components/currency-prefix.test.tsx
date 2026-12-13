// The price fields' persistent "$" (Vercel comment PgoXfkalOERL; Josh,
// 2026-12-13): drawn beside the input, never in its value, hidden from the
// accessibility tree, not focusable.
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { CurrencyPrefix, withoutTypedSign } from "./currency-prefix";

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
