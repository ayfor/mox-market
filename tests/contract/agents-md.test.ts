// S0.4 T11 (AC-7; S0.4d8): AGENTS.md's Migrations numbering names every
// migration through 0004 with its story, and its Stack line matches
// package.json: Headless UI is installed, Zustand and Recharts are not.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const agents = readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const deps: Record<string, string> = {
  ...pkg.dependencies,
  ...pkg.devDependencies,
};

describe("AGENTS.md (S0.4 T11)", () => {
  test("Migrations numbering names 0000 to 0004 with their stories", () => {
    expect(agents).toContain(
      "Numbering: `0000` baseline (S1.1), `0001` price_history (S0.1), `0002` recommendation_log (S5.1), `0003` reference_rates (S2.9), `0004` rls_legacy_tables (S0.4).",
    );
  });

  test("the numbering covers every migration directory on disk", () => {
    const dirs = readdirSync(path.join(ROOT, "prisma", "migrations"), {
      withFileTypes: true,
    })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    for (const dir of dirs) {
      const [number, ...rest] = dir.split("_");
      expect(agents, dir).toContain(`\`${number}\` ${rest.join("_")}`);
    }
  });

  test("the Stack line says Zustand and Recharts are not installed, and package.json agrees", () => {
    expect(agents).toContain(
      "Headless UI is installed; Zustand and Recharts are not.",
    );
    expect(agents).not.toMatch(/Zustand and Recharts are installed/);
    expect(deps).toHaveProperty("@headlessui/react");
    expect(deps).not.toHaveProperty("zustand");
    expect(deps).not.toHaveProperty("recharts");
  });

  // S0.5 T14 (S0.5d6): the Stack line names the Next minor package.json pins.
  test("AGENTS.md's Stack line names the pinned Next minor", () => {
    const [major, minor] = String(pkg.dependencies.next).split(".");
    expect(agents).toContain(
      `- Next.js ${major}.${minor} App Router, React 19.2, TypeScript 5.8.`,
    );
    expect(`${major}.${minor}`).toBe("16.5");
  });
});
