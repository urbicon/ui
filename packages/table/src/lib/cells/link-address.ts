/** Schemes whose address is itself a script, or a document. */
const CONTENT_SCHEMES = ['javascript:', 'vbscript:', 'data:'];

/**
 * Whether `address` leads somewhere, rather than carrying what it opens. Any
 * scheme that names a place passes, an app's own (`slack:`) included.
 *
 * The scheme is read by the URL parser because the browser reads it that way:
 * it drops tabs, line breaks and leading control characters and ignores case,
 * so a comparison of the text would miss spellings that still run. What the
 * parser rejects opens nothing and is no address either.
 *
 * The base stands in for the page, whose address a server render does not know;
 * it only supplies a scheme to addresses that have none.
 */
export function isLinkAddress(address: string): boolean {
  try {
    return !CONTENT_SCHEMES.includes(new URL(address, 'https://page.invalid').protocol);
  } catch {
    return false;
  }
}
