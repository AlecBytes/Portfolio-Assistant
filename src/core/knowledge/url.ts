// Core's type environment has no URL global, so URLs are matched against a strict allowlist.
const FORBIDDEN_CHARACTERS = /[\s\\\p{Cc}\p{Cf}\p{Cs}]/u;
const HTTPS_URL =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}(?::\d{1,5})?(?:[/?#].*)?$/i;
const SAME_SITE_PATH = /^\/(?!\/)/;

/** Whether a source URL is an absolute HTTPS URL or a path on the same site. */
export function isSafeSourceUrl(url: string): boolean {
  return !FORBIDDEN_CHARACTERS.test(url) && (HTTPS_URL.test(url) || SAME_SITE_PATH.test(url));
}
