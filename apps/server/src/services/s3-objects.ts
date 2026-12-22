/**
 * Reading an S3-compatible bucket's folder (ADR 0028): its objects listed (ListObjectsV2) and each
 * one fetched, every request signed with the person's keys (AWS Signature Version 4), or sent
 * unsigned to a public bucket. Nothing is written to a bucket.
 */
import { createHash, createHmac } from "node:crypto";
import { Duration, Effect, Schema } from "effect";

/** A bucket could not be listed or read, with why, as the reference's row says it. */
export class S3Failure extends Schema.TaggedError<S3Failure>()("S3Failure", {
  message: Schema.String,
}) {}

/** The keys a bucket is read with. */
export interface S3Keys {
  readonly id: string;
  readonly secret: string;
  /** A temporary key's session token, as a profile signed in through SSO has. */
  readonly token?: string;
}

/** Where a bucket's folder is, and how it is reached. */
export interface S3Place {
  readonly bucket: string;
  /** The storage's address; AWS's own for the region when absent. */
  readonly endpoint?: string;
  readonly prefix?: string;
  readonly region: string;
}

/** An object in the folder: its key in the bucket, and its size. */
export interface S3Object {
  readonly key: string;
  readonly size: number;
}

/** How long one request may take. */
const REQUEST_SECONDS = 60;

/** Characters S3 takes as themselves in a signed path or query. */
const UNRESERVED_RE = /[^A-Za-z0-9\-._~]/g;

const encoded = (value: string) =>
  value.replace(
    UNRESERVED_RE,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`
  );

/** A key as a path, each of its segments encoded as a signature reads it. */
const keyPath = (key: string) => key.split("/").map(encoded).join("/");

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const hmac = (key: string | Buffer, value: string) =>
  createHmac("sha256", key).update(value).digest();

/** A bucket name a virtual host's certificate covers: no dots. */
const HOSTABLE_RE = /^[a-z0-9-]+$/;
const TRAILING_SLASHES_RE = /\/+$/;
const DATE_MARKS_RE = /[-:]/g;
const MILLISECONDS_RE = /\.\d{3}/;
const CODE_RE = /<Code>([^<]*)<\/Code>/;

/** The first group `re` finds in `text`, if it finds one. */
const firstGroup = (re: RegExp, text: string): string | undefined => {
  const match: RegExpExecArray | null = re.exec(text);
  return match === null ? undefined : match[1];
};

/**
 * The URL of `key` in the bucket (empty for the bucket itself): under the endpoint's path when one
 * is given, as compatible storage takes it; on the bucket's own host at AWS, unless a dot in its
 * name would not match the host's certificate.
 */
export const objectUrl = (place: S3Place, key: string): URL => {
  const path = key === "" ? "" : keyPath(key);
  if (place.endpoint !== undefined) {
    const base = place.endpoint.replace(TRAILING_SLASHES_RE, "");
    return new URL(`${base}/${encoded(place.bucket)}/${path}`);
  }
  return HOSTABLE_RE.test(place.bucket)
    ? new URL(
        `https://${place.bucket}.s3.${place.region}.amazonaws.com/${path}`
      )
    : new URL(
        `https://s3.${place.region}.amazonaws.com/${place.bucket}/${path}`
      );
};

/** Code-point order, as a canonical request sorts its query. */
const byText = (a: string, b: string) => {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

/**
 * A query as a signature reads it, each name and value encoded and in order: a URL is sent with
 * this query too, so the storage reads the one that was signed.
 */
const canonicalQuery = (params: Iterable<readonly [string, string]>) =>
  [...params]
    .map(([name, value]) => [encoded(name), encoded(value)] as const)
    .sort(([a, x], [b, y]) => byText(a, b) || byText(x, y))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");

/** `20261222T101500Z`, as a signature dates a request. */
const amzDate = (at: Date) =>
  at.toISOString().replace(DATE_MARKS_RE, "").replace(MILLISECONDS_RE, "");

/**
 * The headers a GET of `url` is sent with: signed with `keys` (Signature Version 4) at `at`, or
 * none for a public bucket.
 */
export const signedGet = (
  url: URL,
  region: string,
  keys: S3Keys | undefined,
  at: Date
): Record<string, string> => {
  if (keys === undefined) {
    return {};
  }
  const stamp = amzDate(at);
  const day = stamp.slice(0, 8);
  const payload = sha256("");
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payload,
    "x-amz-date": stamp,
    ...(keys.token !== undefined && { "x-amz-security-token": keys.token }),
  };
  const names = Object.keys(headers).sort();
  const query = canonicalQuery(url.searchParams.entries());
  const request = [
    "GET",
    url.pathname,
    query,
    ...names.map((name) => `${name}:${headers[name]}`),
    "",
    names.join(";"),
    payload,
  ].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(request)].join("\n");
  const key = hmac(
    hmac(hmac(hmac(`AWS4${keys.secret}`, day), region), "s3"),
    "aws4_request"
  );
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  const { host: _host, ...sent } = headers;
  return {
    ...sent,
    authorization: `AWS4-HMAC-SHA256 Credential=${keys.id}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`,
  };
};

const failedAt = (place: S3Place, why: string) =>
  new S3Failure({ message: `Bucket ${place.bucket} ${why}` });

/** One signed GET, its body as bytes; a refusal fails with what the storage said. */
const get = (place: S3Place, url: URL, keys: S3Keys | undefined, at: Date) =>
  Effect.timeoutOrElse(fetched(place, url, keys, at), {
    duration: Duration.seconds(REQUEST_SECONDS),
    orElse: () =>
      Effect.fail(
        failedAt(place, `did not answer in ${REQUEST_SECONDS} seconds`)
      ),
  });

const fetched = Effect.fnUntraced(function* (
  place: S3Place,
  url: URL,
  keys: S3Keys | undefined,
  at: Date
) {
  const failed = (why: string) => failedAt(place, why);
  const response = yield* Effect.tryPromise({
    catch: (cause) =>
      failed(
        `could not be reached: ${cause instanceof Error ? cause.message : String(cause)}`
      ),
    try: (signal) =>
      fetch(url, {
        headers: signedGet(url, place.region, keys, at),
        signal,
      }),
  });
  const bytes = yield* Effect.tryPromise({
    catch: () => failed("could not be read"),
    try: () => response.arrayBuffer(),
  });
  if (!response.ok) {
    const text = new TextDecoder().decode(bytes);
    const code = firstGroup(CODE_RE, text);
    return yield* failed(
      `answered ${response.status}${code === undefined ? "" : ` ${code}`}`
    );
  }
  return new Uint8Array(bytes);
});

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
};

const ENTITY_RE = /&(amp|apos|gt|lt|quot|#\d+|#x[0-9a-f]+);/gi;

/** XML text as itself: its entities read back. */
const unescaped = (text: string) =>
  text.replace(ENTITY_RE, (_match, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    }
    if (name.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
    }
    return ENTITIES[name.toLowerCase()] ?? "";
  });

const CONTENTS_RE = /<Contents>([\s\S]*?)<\/Contents>/g;
const KEY_RE = /<Key>([\s\S]*?)<\/Key>/;
const SIZE_RE = /<Size>(\d+)<\/Size>/;
const TRUNCATED_RE = /<IsTruncated>true<\/IsTruncated>/;
const NEXT_RE = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/;

/** One page of a listing, as ListObjectsV2 answers it. */
export const listingOf = (xml: string) => ({
  next: TRUNCATED_RE.test(xml)
    ? unescaped(firstGroup(NEXT_RE, xml) ?? "")
    : undefined,
  objects: [...xml.matchAll(CONTENTS_RE)].flatMap(([, entry = ""]) => {
    const key = firstGroup(KEY_RE, entry);
    return key === undefined
      ? []
      : [
          {
            key: unescaped(key),
            size: Number(firstGroup(SIZE_RE, entry) ?? 0),
          } satisfies S3Object,
        ];
  }),
});

/**
 * Every object in the folder, a page at a time; more than `most` fails, as a folder too large to
 * keep a copy of.
 */
export const listObjects = Effect.fnUntraced(function* (
  place: S3Place,
  keys: S3Keys | undefined,
  at: Date,
  most: number
) {
  const objects: S3Object[] = [];
  let token: string | undefined;
  do {
    const url = objectUrl(place, "");
    url.search = canonicalQuery([
      ["list-type", "2"],
      ...(place.prefix ? [["prefix", place.prefix] as const] : []),
      ...(token === undefined ? [] : [["continuation-token", token] as const]),
    ]);
    const page = listingOf(
      new TextDecoder().decode(yield* get(place, url, keys, at))
    );
    objects.push(...page.objects);
    if (objects.length > most) {
      return yield* new S3Failure({
        message: `Bucket ${place.bucket} holds more than ${most} files there: choose a folder in it`,
      });
    }
    token = page.next || undefined;
  } while (token !== undefined);
  return objects;
});

/** One object's contents. */
export const getObject = (
  place: S3Place,
  key: string,
  keys: S3Keys | undefined,
  at: Date
) => get(place, objectUrl(place, key), keys, at);
