import { eq, sql } from 'drizzle-orm';
import { adminDb } from '../db/client';
import { appSettings } from '../db/schema';
import { securityAlertEmail } from '../emails/templates';
import { isEmailConfigured, sendEmail } from '../lib/email';
import { env } from '../lib/env';
import { logger } from '../lib/logger';
import { readSecurityEvents, type SecurityEventSeries } from '../lib/security-events';
import { listSuperAdminEmails, withTryAdvisoryLock } from './host-maintenance-email';

/**
 * Emails the super admins when the last whole minute had at least
 * SECURITY_ALERT_PER_MINUTE wrong passwords plus rate-limit refusals (0 turns
 * it off). At most one email an hour: an advisory lock picks one replica and
 * the record in app_settings (NOTICE_KEY) remembers the last send.
 */

export const SECURITY_ALERT_LOCK_KEY = '7264519330021878';
export const NOTICE_KEY = 'security_alert_notice';
const QUIET_MS = 60 * 60_000;

export type AlertDeps = {
  threshold: number;
  emailConfigured(): boolean;
  readEvents(): Promise<SecurityEventSeries>;
  withTryLock<T>(fn: () => Promise<T>): Promise<T | 'locked'>;
  readLastEmailedAt(): Promise<string | null>;
  writeLastEmailedAt(iso: string): Promise<void>;
  listRecipients(): Promise<string[]>;
  send(to: string[], email: { subject: string; html: string }): Promise<void>;
};

export type AlertOutcome = 'off' | 'quiet' | 'locked' | 'recently-sent' | 'no-recipients' | 'sent';

export async function runSecurityAlertCheck(now: Date, deps: AlertDeps): Promise<AlertOutcome> {
  if (deps.threshold <= 0 || !deps.emailConfigured()) return 'off';
  const series = await deps.readEvents();
  // The second to last entry is the last whole minute (the last is still running).
  const i = series.minutes.length - 2;
  const failedLogins = series.counts.failed_login[i] ?? 0;
  const rateLimited = series.counts.rate_limited[i] ?? 0;
  if (failedLogins + rateLimited < deps.threshold) return 'quiet';

  const outcome = await deps.withTryLock<AlertOutcome>(async () => {
    const last = await deps.readLastEmailedAt();
    if (last && now.getTime() - Date.parse(last) < QUIET_MS) return 'recently-sent';
    const to = await deps.listRecipients();
    if (to.length === 0) return 'no-recipients';
    const email = securityAlertEmail({
      minute: series.minutes[i],
      failedLogins,
      rateLimited,
      dashboardUrl: `${env.SITE_URL.replace(/\/+$/, '')}/admin`,
    });
    await deps.send(to, email);
    await deps.writeLastEmailedAt(now.toISOString());
    return 'sent';
  });
  return outcome;
}

const realDeps: AlertDeps = {
  threshold: env.SECURITY_ALERT_PER_MINUTE,
  emailConfigured: isEmailConfigured,
  readEvents: () => readSecurityEvents(1),
  withTryLock: (fn) => withTryAdvisoryLock(SECURITY_ALERT_LOCK_KEY, fn),
  async readLastEmailedAt() {
    const [row] = await adminDb
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, NOTICE_KEY))
      .limit(1);
    return (row?.value as { lastEmailedAt?: string } | undefined)?.lastEmailedAt ?? null;
  },
  async writeLastEmailedAt(iso) {
    const value = { lastEmailedAt: iso };
    await adminDb
      .insert(appSettings)
      .values({ key: NOTICE_KEY, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: sql`now()` } });
  },
  listRecipients: listSuperAdminEmails,
  // One message per address, so recipients do not see each other.
  async send(to, email) {
    for (const addr of to)
      await sendEmail({ to: [addr], subject: email.subject, html: email.html });
  },
};

/** Check once a minute. The timer is unref'd; the returned function stops it. */
export function startSecurityAlerts(deps: AlertDeps = realDeps): () => void {
  const timer = setInterval(async () => {
    try {
      const outcome = await runSecurityAlertCheck(new Date(), deps);
      if (outcome === 'sent') logger.warn('security-alert-email: spike reported to super admins');
    } catch (err) {
      logger.error({ err }, 'security-alert-email: check failed');
    }
  }, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
