// T24 (AC-14): the tracked, placeholder-only .env.example.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const example = readFileSync(path.join(ROOT, ".env.example"), "utf8");

function entries(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    const key = line.slice(0, eq).trim();
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^"(.*)"$/, "$1");
    map.set(key, value);
  }
  return map;
}

const env = entries(example);

describe(".env.example", () => {
  test("is tracked by git", () => {
    expect(() =>
      execFileSync("git", ["ls-files", "--error-unmatch", ".env.example"], {
        cwd: ROOT,
        stdio: "pipe",
      }),
    ).not.toThrow();
  });

  // S13.1: Card Kingdom is held (ruling mox-pr57-card-kingdom = tcg-only),
  // so its variable is not read and is not offered here.
  test("defines exactly POSTGRES_PRISMA_URL, POSTGRES_URL_NON_POOLING, CRON_SECRET and S13.1's one affiliate identifier", () => {
    expect([...env.keys()].sort()).toEqual([
      "CRON_SECRET",
      "POSTGRES_PRISMA_URL",
      "POSTGRES_URL_NON_POOLING",
      "TCGPLAYER_AFFILIATE_LINK_BASE",
    ]);
  });

  // S13.1 T13 (AC-4): a placeholder only. An empty value reads as unset, so
  // a copied .env gives no retailer link and never an affiliate parameter.
  test("TCGPLAYER_AFFILIATE_LINK_BASE is empty", () => {
    expect(env.get("TCGPLAYER_AFFILIATE_LINK_BASE")).toBe("");
  });

  test("the held retailer's variable is named nowhere in .env.example or the README", () => {
    expect(example).not.toContain("CARDKINGDOM");
    expect(readFileSync(path.join(ROOT, "README.md"), "utf8")).not.toContain(
      "CARDKINGDOM",
    );
  });

  // Critique I3, then Josh's ruling mox-pr57-footer = later (2027-01-02):
  // the spec's fourth footer line is not in the site yet, and a separate
  // footer story adds it. That story is the gate for setting the identifier.
  const FOOTER_HOLD =
    /not be set in Vercel until the footer story has merged[^\n]*attribution-footer\.md[^\n]*fourth footer line/;

  test(".env.example says the identifier waits for the footer story", () => {
    const comments = example
      .split("\n")
      .filter((l) => l.startsWith("#"))
      .map((l) => l.replace(/^#\s?/, ""))
      .join(" ");
    expect(comments).toMatch(FOOTER_HOLD);
  });

  test("README says the same beside the variable", () => {
    const readme = readFileSync(path.join(ROOT, "README.md"), "utf8");
    expect(readme).toMatch(FOOTER_HOLD);
    expect(readme).not.toMatch(/until Josh has ruled on the footer/);
    const at = readme.search(FOOTER_HOLD);
    const row = readme.indexOf("| `TCGPLAYER_AFFILIATE_LINK_BASE` |");
    expect(row).toBeGreaterThan(0);
    expect(Math.abs(at - row)).toBeLessThan(1500);
  });

  test.each(["POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING"])(
    "%s has host localhost",
    (key) => {
      expect(new URL(env.get(key)!).hostname).toBe("localhost");
    },
  );

  test("CRON_SECRET is exactly replace-me, under a generate-command comment", () => {
    expect(env.get("CRON_SECRET")).toBe("replace-me");
    const lines = example.split("\n");
    const at = lines.findIndex((l) => l.startsWith("CRON_SECRET="));
    expect(lines[at - 1]).toMatch(/^#.*Generate:.*openssl rand -hex 32/);
  });

  test("no URL anywhere in the file has a host other than localhost", () => {
    const hosts = [
      ...example.matchAll(/[a-z][a-z0-9+.-]*:\/\/(?:[^@\s"]*@)?([^:/\s"?]+)/gi),
    ].map((m) => m[1]);
    expect(hosts.length).toBeGreaterThan(0);
    expect(new Set(hosts)).toEqual(new Set(["localhost"]));
  });

  test(".gitignore re-includes .env.example after ignoring .env*", () => {
    const lines = readFileSync(path.join(ROOT, ".gitignore"), "utf8")
      .split("\n")
      .map((l) => l.trim());
    const ignore = lines.indexOf(".env*");
    const allow = lines.indexOf("!.env.example");
    expect(ignore).toBeGreaterThanOrEqual(0);
    expect(allow).toBeGreaterThan(ignore);
  });

  test("git ignores a real .env", () => {
    const out = execFileSync("git", ["check-ignore", ".env", ".env.local"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(out.trim().split("\n")).toEqual([".env", ".env.local"]);
  });
});
