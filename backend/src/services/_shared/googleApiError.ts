import { Readable } from 'stream';

/**
 * What is safe to log or store about a failed Google request. An axios error carries its whole
 * request config, including the bearer token, so nothing else from it may be logged.
 */
export interface GoogleErrorInfo {
  status?: number;
  /** Network-level code such as ECONNABORTED, when there was no response. */
  code?: string;
  /** Google's reasons, most specific first (OAuth `error`, Drive `errors[].reason`, `details[].reason`, `status`). */
  reasons: string[];
}

const MAX_ERROR_BODY_BYTES = 64 * 1024;

async function readErrorBody(body: unknown): Promise<unknown> {
  if (body instanceof Readable) {
    // A streamed download's error body is a stream; read a bounded part of it and release the socket.
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of body) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        chunks.push(buf);
        size += buf.length;
        if (size >= MAX_ERROR_BODY_BYTES) break;
      }
    } catch {
      // Unreadable body: only the status is known.
    } finally {
      body.destroy();
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return undefined;
    }
  }
  if (Buffer.isBuffer(body)) {
    try {
      return JSON.parse(body.toString('utf8'));
    } catch {
      return undefined;
    }
  }
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return undefined;
    }
  }
  return body;
}

function collectReasons(body: unknown): string[] {
  const reasons: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === 'string' && value && !reasons.includes(value)) reasons.push(value);
  };
  if (!body || typeof body !== 'object') return reasons;
  const error = (body as { error?: unknown }).error;
  if (typeof error === 'string') {
    add(error);
    return reasons;
  }
  if (error && typeof error === 'object') {
    const { errors, details, status } = error as {
      errors?: Array<{ reason?: unknown }>;
      details?: Array<{ reason?: unknown }>;
      status?: unknown;
    };
    if (Array.isArray(errors)) errors.forEach((entry) => add(entry?.reason));
    if (Array.isArray(details)) details.forEach((entry) => add(entry?.reason));
    add(status);
  }
  return reasons;
}

/** Reduce a failed axios call to its status and Google's reason. Never throws. */
export async function describeGoogleError(error: unknown): Promise<GoogleErrorInfo> {
  const info: GoogleErrorInfo = { reasons: [] };
  if (!error || typeof error !== 'object') return info;
  const { response, code } = error as {
    response?: { status?: unknown; data?: unknown };
    code?: unknown;
  };
  if (typeof code === 'string') info.code = code;
  if (response) {
    if (typeof response.status === 'number') info.status = response.status;
    info.reasons = collectReasons(await readErrorBody(response.data));
  }
  return info;
}

/** `status=403 reason=accessNotConfigured`, for log lines. */
export function formatGoogleError(info: GoogleErrorInfo): string {
  const parts: string[] = [];
  if (info.status !== undefined) parts.push(`status=${info.status}`);
  if (info.reasons.length > 0) parts.push(`reason=${info.reasons[0]}`);
  if (info.code) parts.push(`code=${info.code}`);
  return parts.length > 0 ? parts.join(' ') : 'no response';
}
