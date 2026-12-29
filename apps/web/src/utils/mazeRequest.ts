import { apiFetch } from './apiFetch.js';
import { stationErrorMessage } from './stationError.js';

/** Every request here can be sent again without counting twice. */
export async function mazeRequest<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(
      `/api/v1/mazes${path}`,
      body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  } catch {
    throw new Error('網路不穩，請再試一次。');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(stationErrorMessage(data, `操作失敗 (${res.status})`));
  return data as T;
}
