/** Message for a failed station request; a disabled card gets its own instructions. */
export function stationErrorMessage(
  body: { code?: string; message?: string },
  fallback: string,
): string {
  if (body.code === 'CREDENTIAL_DISABLED') return '這張卡已停用，請找管理員補發。';
  return body.message || fallback;
}
