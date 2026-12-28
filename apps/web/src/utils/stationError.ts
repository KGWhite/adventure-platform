/** Message for a failed station request; some codes get their own instructions. */
export function stationErrorMessage(
  body: { code?: string; message?: string; statusCode?: number },
  fallback: string,
): string {
  if (body.code === 'CREDENTIAL_DISABLED') return '這張卡已停用，請找管理員補發。';
  if (body.code === 'DATABASE_UNAVAILABLE' || (body.statusCode === 500 && !body.code)) {
    return '系統暫時無法使用，請稍後再試。';
  }
  return body.message || fallback;
}
