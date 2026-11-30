/**
 * Which pages the server answers (ADR 0100): the editor, from this machine, from the server's own
 * address or from an origin it was told of (the desktop app's own editor); a native client sends
 * no origin.
 */
import { HttpServerResponse } from "effect/http";

const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** The page came from this server, whatever address it was reached at. */
const sameOrigin = (origin: string, host: string | undefined) =>
  host !== undefined && URL.canParse(origin) && new URL(origin).host === host;

/**
 * Whether a request may be answered: a browser page is let in when it came from this machine,
 * from this server's own address, or from an origin it was told of (the desktop app's own
 * editor, ADR 0100); a native client sends no origin.
 */
export const originAllowed = (
  { host, origin }: Readonly<Record<string, string | undefined>>,
  allowed: readonly string[]
) =>
  !origin ||
  LOCAL_ORIGIN_RE.test(origin) ||
  sameOrigin(origin, host) ||
  allowed.includes(origin);

/**
 * Whether a request comes from the editor, for a route that reaches out of the machine on it
 * (ADR 0166): `originAllowed`, and without an origin not from another site's page, which an
 * image of that page sends without one.
 */
export const fromEditor = (
  headers: Readonly<Record<string, string | undefined>>,
  allowed: readonly string[]
) =>
  headers.origin
    ? originAllowed(headers, allowed)
    : headers["sec-fetch-site"] !== "cross-site";

export const originRefused = () =>
  HttpServerResponse.text("origin not allowed", { status: 403 });
