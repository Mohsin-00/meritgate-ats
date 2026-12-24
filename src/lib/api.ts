export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

let onSignedOut: () => void = () => {};
/** Called when the server says the session has ended. */
export function setSignedOutHandler(handler: () => void): void {
  onSignedOut = handler;
}

async function request(method: Method, path: string, body?: unknown, background = false): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'meritgate',
        ...(background ? { 'X-Background': '1' } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
    if (response.status === 401 && !path.startsWith('/auth/')) onSignedOut();
    throw new ApiError(response.status, data.error ?? 'Something went wrong. Please try again.', data.fields);
  }
  return response;
}

export async function api<T = unknown>(method: Method, path: string, body?: unknown, background = false): Promise<T> {
  return (await request(method, path, body, background)).json() as Promise<T>;
}

/** Fetches a file and hands it to the browser's download manager. */
export async function download(method: 'GET' | 'POST', path: string, fallbackName: string, body?: unknown): Promise<void> {
  const response = await request(method, path, body);
  const name = response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const messageOf = (err: unknown): string =>
  err instanceof Error ? err.message : 'Something went wrong. Please try again.';
