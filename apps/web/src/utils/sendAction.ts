import { apiFetch } from './apiFetch.js';
import { stationErrorMessage } from './stationError.js';

const ANSWER_TIMEOUT_MS = 5000;
const MAX_RESENDS = 2;
// The proxy answers these while the server itself is unreachable
const GATEWAY_ERRORS = [502, 504];

/** retryable: sending the same action again may work and never counts twice. */
export class ActionError extends Error {
  readonly retryable: boolean;
  readonly code?: string;

  constructor(message: string, retryable: boolean, code?: string) {
    super(message);
    this.retryable = retryable;
    this.code = code;
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** null when no answer arrived in time */
async function sendOnce(path: string, body: string): Promise<{ res: Response; data: any } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANSWER_TIMEOUT_MS);
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    if (GATEWAY_ERRORS.includes(res.status)) return null;
    let data = {};
    try {
      data = JSON.parse(text);
    } catch {
      // Not an answer from the API; the status decides
    }
    return { res, data };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Posts an action whose body carries a requestId. Without an answer within
 * five seconds it is sent again, unchanged, at most twice.
 */
export async function sendAction<T>(
  path: string,
  body: { requestId: string },
  onResend: () => void,
): Promise<T> {
  const payload = JSON.stringify(body);
  for (let attempt = 0; ; attempt++) {
    const sentAt = Date.now();
    const answer = await sendOnce(path, payload);
    if (answer?.res.ok) return answer.data as T;
    if (answer) {
      const { res, data } = answer;
      const fallback = res.status >= 500 ? '系統暫時無法使用，請稍後再試。' : `操作失敗 (${res.status})`;
      throw new ActionError(stationErrorMessage(data, fallback), res.status >= 500, data.code);
    }
    if (attempt === MAX_RESENDS) throw new ActionError('網路不穩，請重試。', true);
    onResend();
    // A refused connection fails at once; give the network the same five seconds
    await wait(ANSWER_TIMEOUT_MS - (Date.now() - sentAt));
  }
}
