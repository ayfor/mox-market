// The one gate every built link passes (S13.1 AC-2): https, an allowlisted
// host, no credentials, the default port. A link that fails is dropped by its
// builder, never rendered.

/** The longest card name a search link carries; Magic's longest is under 150. */
export const MAX_NAME_LENGTH = 200;

/** True when `href` is an https URL on one of `hosts`, with no userinfo or port. */
export function isAllowedUrl(href: string, hosts: readonly string[]): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    hosts.includes(url.hostname) &&
    url.username === "" &&
    url.password === "" &&
    url.port === ""
  );
}

/**
 * The name a search link carries: the front face of a double-faced card (the
 * text before " // "), trimmed, with control characters removed. Null when
 * nothing is left or it is too long, so no search link is built.
 */
export function searchName(name: string): string | null {
  const front = name.split(" // ")[0] ?? "";
  const clean = front.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (clean === "" || clean.length > MAX_NAME_LENGTH) return null;
  return clean;
}
