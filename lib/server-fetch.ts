import https from "node:https";

export interface TransportErrorTracker {
  lastError?: string;
  lastCause?: string;
}

/**
 * Extracts a detailed diagnostic string from nested JS / Undici / Node socket errors
 * without exposing secret tokens or keys.
 */
export function extractErrorDiagnostics(err: unknown): {
  message: string;
  cause: string;
} {
  if (!(err instanceof Error)) {
    const text = String(err || "Unknown error");
    return { message: text, cause: "" };
  }

  const parts: string[] = [];
  let cursor: unknown = err.cause;
  let depth = 0;

  while (cursor && depth < 4) {
    if (cursor instanceof Error) {
      const sock = cursor as Error & {
        code?: string;
        errno?: number | string;
        syscall?: string;
        address?: string;
        port?: number;
      };
      const meta = [
        sock.code,
        sock.syscall,
        sock.address
          ? `${sock.address}${sock.port ? `:${sock.port}` : ""}`
          : undefined,
      ]
        .filter(Boolean)
        .join(" ");
      parts.push(meta ? `${cursor.message} [${meta}]` : cursor.message);
      cursor = cursor.cause;
    } else {
      parts.push(String(cursor));
      break;
    }
    depth += 1;
  }

  return {
    message: err.message || err.name || "Unknown error",
    cause: parts.join(" -> "),
  };
}

export function formatErrorDetails(err: unknown): string {
  const { message, cause } = extractErrorDiagnostics(err);
  return cause ? `${message} (Cause: ${cause})` : message;
}

async function toBodyBuffer(
  body: BodyInit | null | undefined
): Promise<Buffer | undefined> {
  if (body === null || body === undefined) return undefined;
  if (typeof body === "string") return Buffer.from(body, "utf8");
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) {
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  }
  if (body instanceof URLSearchParams) return Buffer.from(body.toString(), "utf8");
  if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());
  const chunks: Uint8Array[] = [];
  const reader = (body as ReadableStream<Uint8Array>).getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * IPv4-only fallback transport via node:https for networks where DNS64/NAT64 IPv6
 * or Undici connection pooling causes `TypeError: fetch failed` timeouts in Node.
 */
async function ipv4HttpsFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const targetUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;

  const parsedUrl = new URL(targetUrl);
  const method =
    init?.method ||
    (typeof input === "object" && "method" in input ? input.method : undefined) ||
    "GET";

  const hdrs = new Headers(
    typeof input === "object" && "headers" in input ? input.headers : undefined
  );
  if (init?.headers) {
    new Headers(init.headers).forEach((val, key) => {
      hdrs.set(key, val);
    });
  }

  const rawBody =
    init?.body !== undefined
      ? init.body
      : typeof input === "object" && "body" in input && input.body
      ? input.body
      : undefined;
  const payload = await toBodyBuffer(rawBody);

  const outgoingHeaders: Record<string, string> = {};
  hdrs.forEach((val, key) => {
    if (key.toLowerCase() !== "content-length") {
      outgoingHeaders[key] = val;
    }
  });
  if (payload && payload.length > 0) {
    outgoingHeaders["content-length"] = String(payload.length);
  }

  return new Promise<Response>((resolve, reject) => {
    const req = https.request(
      parsedUrl,
      {
        method,
        family: 4,
        headers: outgoingHeaders,
        timeout: 15_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const responseHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) responseHeaders.append(k, item);
            } else if (typeof v === "string") {
              responseHeaders.set(k, v);
            }
          }
          const status = res.statusCode || 500;
          const emptyBody = status === 204 || status === 205 || status === 304;
          const bodyBuffer = Buffer.concat(chunks);
          resolve(
            new Response(emptyBody ? null : bodyBuffer, {
              status,
              statusText: res.statusMessage || "",
              headers: responseHeaders,
            })
          );
        });
      }
    );

    if (init?.signal) {
      if (init.signal.aborted) {
        req.destroy(new Error("Request aborted"));
        return;
      }
      init.signal.addEventListener(
        "abort",
        () => req.destroy(new Error("Request aborted")),
        { once: true }
      );
    }

    req.on("timeout", () => {
      req.destroy(new Error("HTTPS IPv4 request timed out after 15000ms"));
    });

    req.on("error", reject);

    if (payload && payload.length > 0) {
      req.write(payload);
    }
    req.end();
  });
}

/**
 * Resilient non-cached fetch for Node.js server contexts calling Supabase.
 * Automatically falls back to an IPv4-only HTTPS request if global `fetch` hits a transport error.
 */
export function createResilientServerFetch(
  tracker?: TransportErrorTracker
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const fetchInit: RequestInit = {
      ...init,
      cache: "no-store",
    };

    try {
      return await fetch(input, fetchInit);
    } catch (primaryErr: unknown) {
      try {
        return await ipv4HttpsFetch(input, fetchInit);
      } catch (fallbackErr: unknown) {
        const primaryDiag = formatErrorDetails(primaryErr);
        const fallbackDiag = formatErrorDetails(fallbackErr);
        const combinedCause =
          primaryDiag === fallbackDiag
            ? primaryDiag
            : `fetch: ${primaryDiag} | ipv4-https: ${fallbackDiag}`;

        if (tracker) {
          tracker.lastError = primaryDiag;
          tracker.lastCause = combinedCause;
        }

        const enriched = new Error(`fetch failed: ${combinedCause}`);
        (enriched as Error & { cause?: unknown }).cause = fallbackErr;
        throw enriched;
      }
    }
  };
}
