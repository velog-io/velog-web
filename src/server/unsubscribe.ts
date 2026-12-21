import { getV3CurrentUser, updateEmailRules } from '@/lib/graphql/v3';
import { hasSessionCookie } from '@/lib/api/sessionCookies';

export async function unsubscribeNotifications(viewerId: string, cookie: string | undefined) {
  if (!cookie || !hasSessionCookie(cookie)) return 'session-changed';
  // Use the same request cookies for both operations, even if another tab changes accounts.
  const user = await getV3CurrentUser(cookie);
  if (!user || !viewerId || user.id !== viewerId) return 'session-changed';
  const rules = user.user_meta;
  if (rules?.email_notification === false) return 'already-off';
  if (typeof rules?.email_promotion !== 'boolean') throw new Error('Missing email preferences');
  const result = await updateEmailRules({ notification: false, promotion: rules.email_promotion }, cookie);
  if (result?.email_notification !== false) throw new Error('Failed to disable comment notifications');
  return 'unsubscribed';
}
