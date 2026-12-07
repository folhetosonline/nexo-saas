/** fetch com timeout, retry exponencial em 429/5xx e erro legível. */
export class HttpError extends Error {
  constructor(public status: number, public url: string, public body: string) {
    super(`HTTP ${status} em ${new URL(url).host}: ${body.slice(0, 200)}`);
  }
}

export async function http<T = unknown>(
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number; as?: 'json' | 'text' } = {},
): Promise<T> {
  const { timeoutMs = 20000, retries = 2, as = 'json', ...rest } = init;
  let last: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...rest,
        signal: ctl.signal,
        headers: { 'user-agent': 'nexo-platform/0.1', accept: as === 'json' ? 'application/json' : '*/*', ...(rest.headers ?? {}) },
      });
      if (!res.ok) {
        const body = await res.text();
        const err = new HttpError(res.status, url, body);
        if (res.status === 429 || res.status >= 500) { last = err; await sleep(500 * 2 ** attempt); continue; }
        throw err;
      }
      return (as === 'json' ? await res.json() : await res.text()) as T;
    } catch (e) {
      if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
      last = e;
      if (attempt < retries) await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
