export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
export const CONFIRM_RESEND_MS = 60 * 1000;

export function confirmTokenExpired(sentAt?: string) {
  if (!sentAt) return true;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent)) return true;
  return Date.now() - sent > CONFIRM_TTL_MS;
}

export function confirmResendWaitMs(sentAt?: string) {
  if (!sentAt) return 0;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent)) return 0;
  return Math.max(0, CONFIRM_RESEND_MS - (Date.now() - sent));
}
