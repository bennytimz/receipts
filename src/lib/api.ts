// Fetch wrapper for the Receipts API: same-origin cookies, the CSRF header on
// mutations, and errors with a human message attached.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: Record<string, unknown>;
  constructor(status: number, code: string, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function csrf(): string {
  return /(?:^|;\s*)rcpt_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? '';
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers = new Headers(init.headers);
  if (method !== 'GET') {
    headers.set('x-csrf-token', csrf());
    if (init.body) headers.set('content-type', 'application/json');
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'offline', 'You seem to be offline. We’ll try again when you’re back.');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(body.error ?? 'error'),
      String(body.message ?? 'Something went wrong. Please try again.'),
      body,
    );
  }
  return body as T;
}
