import { setTimeout as wait } from "node:timers/promises";

const temporaryStatuses = new Set([408, 500, 502, 503, 504]);
const temporaryErrors = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
  "TimeoutError",
]);

// Confirm failed HEAD probes with a real GET. A persistent transport failure
// must not be confused with an HTTP response or considered a successful check.
export async function probeLink(url, request = fetch, delay = wait) {
  const attempts = [];
  for (const method of ["HEAD", "GET", "GET"]) {
    let retry;
    try {
      const response = await request(url, {
        method,
        redirect: "follow",
        headers: { "user-agent": "k-y.cc-link-check" },
        signal: AbortSignal.timeout(20_000),
      });
      await response.body?.cancel();
      attempts.push(`${method} HTTP ${response.status}`);
      if (response.ok) return { ok: true, attempts };
      retry =
        temporaryStatuses.has(response.status) ||
        (method === "HEAD" && [403, 404, 405, 501].includes(response.status));
    } catch (error) {
      const code = error.cause?.code ?? error.code ?? error.name;
      attempts.push(`${method} ${code}`);
      retry = temporaryErrors.has(code);
    }
    if (!retry || attempts.length === 3) break;
    await delay(250 * attempts.length);
  }
  return { ok: false, attempts };
}
