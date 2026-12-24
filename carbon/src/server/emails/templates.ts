/**
 * Transactional email templates.
 *
 * Uses simple HTML strings rather than React Email to avoid adding
 * a build-time dependency. Swap for @react-email/components if you
 * need richer templating.
 */

import type { HostServer } from '../../shared/host-maintenance';
// Every interpolated text value goes through escapeHtml, so a name or org
// name cannot inject HTML into an email.
import { escapeHtml } from '../lib/html';

const PROJECT_DISPLAY_NAME = '{{PROJECT_DISPLAY_NAME}}';

function layout(content: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background: #f4f4f5; color: #18181b; }
    .container { max-width: 560px; margin: 0 auto; padding: 40px 20px; }
    .card { background: #fff; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    .btn { display: inline-block; padding: 10px 24px; background: #18181b; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 14px; }
    .footer { text-align: center; padding: 24px 0; font-size: 12px; color: #71717a; }
    h1 { font-size: 20px; margin: 0 0 16px; }
    p { font-size: 14px; line-height: 1.6; margin: 0 0 16px; color: #3f3f46; }
    .highlight { background: #f4f4f5; border-radius: 6px; padding: 12px 16px; font-size: 14px; margin: 16px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      ${content}
    </div>
    <div class="footer">
      ${PROJECT_DISPLAY_NAME}
    </div>
  </div>
</body>
</html>`;
}

/**
 * An invitation to join an organization. The subject names no organization:
 * the org and inviter names are chosen by whoever sends the invite, so they
 * stay in the (escaped) body and the link always points at this app.
 * `hasAccount` picks the wording: sign in to accept, or sign up with this
 * email first.
 */
export function orgInviteEmail(params: {
  inviterName: string;
  organizationName: string;
  role: string;
  hasAccount: boolean;
  url: string;
}): { subject: string; html: string } {
  const inviter = escapeHtml(params.inviterName);
  const org = escapeHtml(params.organizationName);
  const role = escapeHtml(params.role);
  const next = params.hasAccount
    ? 'Sign in to accept or decline it from your dashboard.'
    : 'Create an account with this email address to accept or decline it.';
  return {
    subject: `You've been invited to join a team on ${PROJECT_DISPLAY_NAME}`,
    html: layout(`
      <h1>You've been invited</h1>
      <p><strong>${inviter}</strong> has invited you to join <strong>${org}</strong> as a <strong>${role}</strong>. ${next}</p>
      <p style="text-align: center; margin: 24px 0;">
        <a href="${params.url}" class="btn">${params.hasAccount ? 'View Invitation' : 'Create Account'}</a>
      </p>
      <p style="font-size: 12px; color: #71717a;">The invitation expires in 7 days. If you were not expecting it, you can ignore this email.</p>
    `),
  };
}

export function subscriptionConfirmEmail(params: {
  userName?: string;
  planName: string;
  amount: string;
  interval: string;
}): { subject: string; html: string } {
  const userName = params.userName ? escapeHtml(params.userName) : null;
  const planName = escapeHtml(params.planName);
  const amount = escapeHtml(params.amount);
  const interval = escapeHtml(params.interval);
  return {
    subject: `Subscription confirmed: ${params.planName} plan`,
    html: layout(`
      <h1>Subscription Confirmed</h1>
      <p>${userName ? `Hi ${userName},` : 'Hi,'}</p>
      <p>You're now on the <strong>${planName}</strong> plan.</p>
      <div class="highlight">
        <strong>${amount}</strong> / ${interval}
      </div>
      <p>You can manage your subscription at any time from your billing settings.</p>
    `),
  };
}

export function paymentFailedEmail(params: {
  userName?: string;
  planName: string;
  billingUrl: string;
}): { subject: string; html: string } {
  const userName2 = params.userName ? escapeHtml(params.userName) : null;
  const planName2 = escapeHtml(params.planName);
  return {
    subject: `Payment failed for your ${PROJECT_DISPLAY_NAME} subscription`,
    html: layout(`
      <h1>Payment Failed</h1>
      <p>${userName2 ? `Hi ${userName2},` : 'Hi,'}</p>
      <p>We were unable to process the payment for your <strong>${planName2}</strong> plan. Please update your payment method to avoid any interruption to your service.</p>
      <p style="text-align: center; margin: 24px 0;">
        <a href="${params.billingUrl}" class="btn">Update Payment Method</a>
      </p>
      <p style="font-size: 12px; color: #71717a;">If you believe this is an error, please contact support.</p>
    `),
  };
}

// ---------------------------------------------------------------------------
// Auth emails (sent by auth/email.ts). The link carries a one-time token and
// is the whole point of the message: one button, plus the raw link for mail
// clients that strip buttons.
// ---------------------------------------------------------------------------

function actionEmail(params: {
  heading: string;
  intro: string;
  button: string;
  url: string;
  footnote: string;
}): string {
  const url = escapeHtml(params.url);
  return layout(`
      <h1>${escapeHtml(params.heading)}</h1>
      <p>${escapeHtml(params.intro)}</p>
      <p style="text-align: center; margin: 24px 0;">
        <a href="${url}" class="btn">${escapeHtml(params.button)}</a>
      </p>
      <p style="font-size: 12px; color: #71717a; word-break: break-all;">Or paste this link into your browser: ${url}</p>
      <p style="font-size: 12px; color: #71717a;">${escapeHtml(params.footnote)}</p>
    `);
}

export function verifyEmailEmail(params: { url: string }): { subject: string; html: string } {
  return {
    subject: `Confirm your email for ${PROJECT_DISPLAY_NAME}`,
    html: actionEmail({
      heading: 'Confirm your email',
      intro: `Confirm this address to finish setting up your ${PROJECT_DISPLAY_NAME} account.`,
      button: 'Confirm email',
      url: params.url,
      footnote: "If you didn't create an account, you can ignore this email.",
    }),
  };
}

export function resetPasswordEmail(params: { url: string }): { subject: string; html: string } {
  return {
    subject: `Reset your ${PROJECT_DISPLAY_NAME} password`,
    html: actionEmail({
      heading: 'Reset your password',
      intro:
        'Someone asked to reset the password for this account. The link works once and expires in an hour.',
      button: 'Choose a new password',
      url: params.url,
      footnote: "If it wasn't you, ignore this email. Your password stays the same.",
    }),
  };
}

export function magicLinkEmail(params: { url: string }): { subject: string; html: string } {
  return {
    subject: `Your ${PROJECT_DISPLAY_NAME} sign-in link`,
    html: actionEmail({
      heading: 'Sign in',
      intro: 'Use this link to sign in. It works once and expires in 5 minutes.',
      button: 'Sign in',
      url: params.url,
      footnote: "If you didn't ask for this link, you can ignore this email.",
    }),
  };
}

// ---------------------------------------------------------------------------
// Security alerts (lib/audit-log.ts) to the account owner: what
// happened, when, from where, and what to do if it was not them. No link
// with a token: the owner signs in the usual way.
// ---------------------------------------------------------------------------

export type SecurityAlertKind =
  | 'password changed'
  | 'two-factor disabled'
  | 'passkey added'
  | 'passkey removed'
  | 'new sign-in'
  | 'password used';

const SECURITY_ALERTS: Record<
  SecurityAlertKind,
  { subject: string; heading: string; what: string; ifNotYou: string }
> = {
  'password changed': {
    subject: `Your ${PROJECT_DISPLAY_NAME} password was changed`,
    heading: 'Your password was changed',
    what: 'The password for your account was just changed.',
    ifNotYou:
      "If this wasn't you, reset your password now with Forgot password on the sign-in page, then sign out your other sessions from Settings, Security.",
  },
  'two-factor disabled': {
    subject: `Two-factor authentication was turned off for ${PROJECT_DISPLAY_NAME}`,
    heading: 'Two-factor authentication was turned off',
    what: 'Two-factor authentication was just turned off for your account, so signing in now needs only your password.',
    ifNotYou:
      "If this wasn't you, reset your password now with Forgot password on the sign-in page, then turn two-factor authentication back on from Settings, Security.",
  },
  'passkey added': {
    subject: `A passkey was added to your ${PROJECT_DISPLAY_NAME} account`,
    heading: 'A passkey was added',
    what: 'A new passkey was just added to your account. It can sign in without your password.',
    ifNotYou:
      "If this wasn't you, reset your password now with Forgot password on the sign-in page. That removes your passkeys and signs out every session.",
  },
  'passkey removed': {
    subject: `A passkey was removed from your ${PROJECT_DISPLAY_NAME} account`,
    heading: 'A passkey was removed',
    what: 'A passkey was just removed from your account and can no longer sign in.',
    ifNotYou:
      "If this wasn't you, reset your password now with Forgot password on the sign-in page, then check your passkeys in Settings, Security.",
  },
  'new sign-in': {
    subject: `New sign-in to your ${PROJECT_DISPLAY_NAME} account`,
    heading: 'New sign-in to your account',
    what: 'Your account was just signed in to from a device or network it has not used recently.',
    ifNotYou:
      "If this wasn't you, change your password now from Settings, Security and sign out your other sessions there. If you can't sign in, use Forgot password on the sign-in page.",
  },
  'password used': {
    subject: `Your ${PROJECT_DISPLAY_NAME} password was used on a new device`,
    heading: 'Your password was used on a new device',
    what: 'The correct password for your account was just entered from a device or network it has not used recently. Signing in also needs your two-factor code, which had not been entered when this email was sent.',
    ifNotYou:
      "If this wasn't you, someone knows your password. Reset it now with Forgot password on the sign-in page, and never share a two-factor code with anyone.",
  },
};

export function accountAlertEmail(
  kind: SecurityAlertKind,
  details: { when: Date; ip?: string | null; userAgent?: string | null }
): { subject: string; html: string } {
  const a = SECURITY_ALERTS[kind];
  const rows = [
    `<strong>When:</strong> ${escapeHtml(details.when.toUTCString())}`,
    details.ip ? `<strong>IP address:</strong> ${escapeHtml(details.ip)}` : '',
    details.userAgent ? `<strong>Device:</strong> ${escapeHtml(details.userAgent)}` : '',
  ].filter(Boolean);
  return {
    subject: a.subject,
    html: layout(`
      <h1>${escapeHtml(a.heading)}</h1>
      <p>${escapeHtml(a.what)}</p>
      <div class="highlight">${rows.join('<br>')}</div>
      <p>If this was you, there is nothing to do.</p>
      <p>${escapeHtml(a.ifNotYou)}</p>
    `),
  };
}

/**
 * Sent daily-checked to the super admins when servers need a restart to
 * finish security updates. The sentences match the admin notice
 * (en.json admin.hostMaintenance.title and body).
 */
export function hostRestartDueEmail(o: {
  servers: HostServer[];
  command: string;
  docsUrl: string;
  reminder: boolean;
}): { subject: string; html: string } {
  const subject = `${o.reminder ? 'Reminder: ' : ''}Restart needed to finish security updates`;
  const names = o.servers.map((s) => s.name).join(', ');
  const lists = o.servers
    .filter((s) => s.packages.length > 0)
    .map(
      (s) =>
        `<p><strong>${escapeHtml(s.name)}</strong></p><div class="highlight">${s.packages
          .map((p) => escapeHtml(p))
          .join('<br>')}</div>`
    )
    .join('');
  return {
    subject,
    html: layout(`
      <h1>A restart is needed to finish security updates</h1>
      <p>Security updates are installed on ${escapeHtml(names)} and take effect after a restart. Nothing restarts on its own. To restart safely, run ${escapeHtml(o.command)} from your project.</p>
      ${lists}
      <p><a href="${escapeHtml(o.docsUrl)}">How updates work</a></p>
    `),
  };
}

export function securityAlertEmail(o: {
  minute: string;
  failedLogins: number;
  rateLimited: number;
  dashboardUrl: string;
}): { subject: string; html: string } {
  return {
    subject: 'Unusual sign-in activity',
    html: layout(`
      <h1>Unusual sign-in activity</h1>
      <p>In the minute from ${escapeHtml(o.minute)} the app saw ${o.failedLogins} wrong passwords and refused ${o.rateLimited} requests for going over a rate limit. The account lockout and rate limits are holding; this is a heads-up so you can look at the source.</p>
      <p><a href="${escapeHtml(o.dashboardUrl)}">Open the admin overview</a></p>
      <p>You get at most one of these an hour. Set SECURITY_ALERT_PER_MINUTE to change the threshold, or to 0 to turn it off.</p>
    `),
  };
}
