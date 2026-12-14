// The S2.9 adversarial review on /evaluate: the page never waits on the
// rate read for a visitor without a CAD preference (critique S29-SCHEMA-1),
// and a CAD preference with no usable rate says so beside the price field
// (AC-5, critique S29-SPEC-2).
import { CurrencyProvider } from "@/components/currency-provider";
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { act, render, screen } from "@testing-library/react";
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import EvaluatePage from "./page";

const state = vi.hoisted(() => ({
  preference: null as "usd" | "cad" | null,
  rate: null as { rateE4: number; date: string } | null,
  hang: false,
}));
vi.mock("../currency-rate", () => ({
  readPreference: async () => state.preference,
  todaysRate: () =>
    state.hang ? new Promise<never>(() => {}) : Promise.resolve(state.rate),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const RATE = { rateE4: 14371, date: "2026-12-11" };

beforeEach(() => {
  state.preference = null;
  state.rate = null;
  state.hang = false;
});

const providerOf = (tree: ReactNode) => {
  if (!isValidElement(tree) || tree.type !== CurrencyProvider) {
    throw new Error("the page is not wrapped in its CurrencyProvider");
  }
  return tree.props as {
    currency: string;
    rate: unknown;
    rateNotice?: boolean;
  };
};

describe("/evaluate and the stored rate (S2.9 critique)", () => {
  test("S29-SCHEMA-1: with no CAD preference it renders while the read is pending", async () => {
    state.hang = true;
    for (const preference of [null, "usd"] as const) {
      state.preference = preference;
      const settled = await Promise.race([
        EvaluatePage().then(() => "rendered"),
        new Promise((resolve) => setTimeout(resolve, 200, "waited")),
      ]);
      expect(settled).toBe("rendered");
    }
  });

  test("S29-SCHEMA-1: the selector gets the pending read, the fields USD", async () => {
    state.rate = RATE;
    const provider = providerOf(await EvaluatePage());
    expect(provider.currency).toBe("usd");
    expect(provider.rate).toBeInstanceOf(Promise);
    await expect(provider.rate).resolves.toEqual(RATE);
    expect(provider.rateNotice ?? false).toBe(false);
  });

  test("a CAD preference waits for the rate and is CAD with it", async () => {
    state.preference = "cad";
    state.rate = RATE;
    const provider = providerOf(await EvaluatePage());
    expect(provider).toMatchObject({ currency: "cad", rate: RATE });
    expect(provider.rateNotice).toBe(false);
  });

  test("S29-SPEC-2: a CAD preference with no rate is USD and shows the note once", async () => {
    state.preference = "cad";
    const tree = await EvaluatePage();
    expect(providerOf(tree)).toMatchObject({
      currency: "usd",
      rate: null,
      rateNotice: true,
    });
    await act(async () => {
      render(tree);
    });
    expect(screen.getAllByText(CURRENCY_COPY.unavailable)).toHaveLength(1);
  });

  test("S29-SPEC-2: no note for a USD visitor", async () => {
    await act(async () => {
      render(await EvaluatePage());
    });
    expect(screen.queryByText(CURRENCY_COPY.unavailable)).toBeNull();
  });
});
