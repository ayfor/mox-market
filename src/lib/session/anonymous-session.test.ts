// S5.2 T6's session half (AC-4's key, no PII; S5.2d6): mm_session is a
// lower-case v4 UUID, httpOnly, SameSite Lax, path /, 24 h, Secure in
// production; a valid one is reused and anything else is reissued.
import { describe, expect, test } from "vitest";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
  sessionKey,
  type SessionCookieOptions,
  type SessionCookieStore,
} from "./anonymous-session";

const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function store(value?: string) {
  const sets: [string, string, SessionCookieOptions][] = [];
  const s: SessionCookieStore = {
    get: (name) =>
      name === SESSION_COOKIE && value !== undefined ? { value } : undefined,
    set: (name, v, options) => sets.push([name, v, options]),
  };
  return { s, sets };
}

describe("sessionKey (T6)", () => {
  test("the cookie is mm_session for 24 hours", () => {
    expect(SESSION_COOKIE).toBe("mm_session");
    expect(SESSION_MAX_AGE_S).toBe(86_400);
  });

  test.each([
    [true, true],
    [false, false],
  ])(
    "no cookie: a fresh v4 UUID, one cookie set (production %s → secure %s)",
    (production, secure) => {
      const { s, sets } = store();
      const key = sessionKey(s, { production });
      expect(key).toMatch(V4);
      expect(sets).toEqual([
        [
          "mm_session",
          key,
          {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            maxAge: 86_400,
            secure,
          },
        ],
      ]);
    },
  );

  test("secure follows NODE_ENV by default", () => {
    const { s, sets } = store();
    sessionKey(s);
    expect(sets[0][2].secure).toBe(process.env.NODE_ENV === "production");
  });

  test("a valid cookie is returned and nothing is set", () => {
    const { s, sets } = store(SESSION_A);
    expect(sessionKey(s)).toBe(SESSION_A);
    expect(sets).toEqual([]);
  });

  test.each([
    ["abc", "abc"],
    ["upper case", SESSION_A.toUpperCase()],
    ["a v1 UUID", "3b241101-e2bb-1255-8caf-4136c566a962"],
    ["empty", ""],
  ])("%s is reissued", (_name, value) => {
    const { s, sets } = store(value);
    const key = sessionKey(s, { randomUUID: () => SESSION_A });
    expect(key).toBe(SESSION_A);
    expect(sets).toHaveLength(1);
    expect(sets[0][1]).toBe(SESSION_A);
  });
});
