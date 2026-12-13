// F5's anonymous session (S5.2d6; F5 §Functionality, No PII): an httpOnly
// random-UUID cookie with a 24-hour life, the app-wide rate-limit key. It is
// set only on a write's response (the disagree POST route, S5.2 Deviation 6):
// the caller passes the cookie store, so nothing under src/lib reads
// next/headers. A missing or malformed value (anything
// but a lower-case RFC 4122 v4 UUID) is replaced. The key is never logged or
// stored; F7 reuses this module.

/** The one cookie name the app sets. */
export const SESSION_COOKIE = "mm_session";

/** 24 hours, in seconds (F5). */
export const SESSION_MAX_AGE_S = 86_400;

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface SessionCookieOptions {
  readonly httpOnly: true;
  readonly sameSite: "lax";
  readonly path: "/";
  readonly maxAge: number;
  readonly secure: boolean;
}

/** The part of Next's cookie store the session needs. */
export interface SessionCookieStore {
  get(name: string): { readonly value: string } | undefined;
  set(name: string, value: string, options: SessionCookieOptions): unknown;
}

export interface SessionKeyOptions {
  readonly randomUUID?: () => string;
  readonly production?: boolean;
}

/** This visitor's session key, issuing the cookie when it is absent or malformed. */
export function sessionKey(
  store: SessionCookieStore,
  {
    randomUUID = () => crypto.randomUUID(),
    production = process.env.NODE_ENV === "production",
  }: SessionKeyOptions = {},
): string {
  const current = store.get(SESSION_COOKIE)?.value;
  if (current !== undefined && UUID_V4.test(current)) return current;
  const fresh = randomUUID();
  store.set(SESSION_COOKIE, fresh, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
    secure: production,
  });
  return fresh;
}
