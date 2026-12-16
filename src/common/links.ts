/**
 * A link for a browser, without the address of the gateway.
 *
 * The media service signs its links with the address it was told is public. A page opened at another
 * address (a colleague on the same network, a host name) would then ask for the audio at an address
 * that is not its own. A path-only link follows the address the page was opened at, and needs no
 * cross-origin permission. Anything that is not a link to the media service is returned as it came.
 */
export function browserLink(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  return parsed.pathname.startsWith('/media/') ? parsed.pathname + parsed.search : url;
}
