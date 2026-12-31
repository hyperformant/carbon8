import { z } from 'zod';
import { AUDIT_EVENT_TYPES } from '../shared/audit-log';
import { SECURITY_EVENT_KINDS } from '../shared/security-events';
import { sessionCookieName } from '../shared/session-cookie';
import { HEX_COLOR, NAVIGATIONS, RADII, THEME_COLORS } from '../shared/theme';
import { env } from './lib/env';
import {
  addMemberSchema,
  adminPaginationSchema,
  createNotificationSchema,
  createOrganizationSchema,
  updateMemberRoleSchema,
  updateNotificationSchema,
  updateOrganizationSchema,
} from './routes/v1';
import { querySchema as auditLogQuerySchema } from './routes/v1/admin/audit-log';
import { updateStatusSchema } from './routes/v1/admin/contact';
import { TRIGGERABLE_JOBS } from './routes/v1/admin/jobs';
import { sendNewsletterSchema } from './routes/v1/admin/newsletter';
import { unlockAccountSchema, updateSettingsSchema } from './routes/v1/auth';
import { checkoutSchema, portalSchema, setupSchema } from './routes/v1/billing';
import { contactSchema } from './routes/v1/contact';
import { presignSchema } from './routes/v1/files';
import { subscribeSchema } from './routes/v1/newsletter';
import { patchSchema as setupProgressSchema } from './routes/v1/setup';
import { themeSchema } from './routes/v1/theme';

/**
 * The API reference: served at /api/openapi.json, shown at /api/docs. It
 * covers every route under /api/v1, /api/files, /api/health, /api/theme and
 * /api/webhooks, and tests/unit/server/openapi.test.ts fails when a route has
 * no entry here or an entry has no route. What a caller sends comes from the
 * schemas the routes validate with. What a route answers is written by hand:
 * change it here together with the route.
 */

// ============================================================================
// TYPES AND HELPERS
// ============================================================================

type Schema = Record<string, unknown>;
type Body = { required: true; content: Record<string, { schema: Schema }> };
type Answer = { description: string; content?: Record<string, { schema: Schema }> };
type Parameter = {
  name: string;
  in: 'path' | 'query';
  required?: boolean;
  description?: string;
  schema: Schema;
};
type Operation = {
  tags: [(typeof tags)[number]['name']];
  summary: string;
  description?: string;
  security?: { sessionCookie?: [] }[];
  parameters?: Parameter[];
  requestBody?: Body;
  responses: Record<number, Answer>;
};

const text = { type: 'string' };
const flag = { type: 'boolean' };
const integer = { type: 'integer' };
const id = { type: 'string', format: 'uuid' };
const time = { type: 'string', format: 'date-time' };

const choice = (values: readonly string[]): Schema => ({ type: 'string', enum: [...values] });
const list = (items: Schema): Schema => ({ type: 'array', items });
const orNull = (schema: Schema): Schema => ({ ...schema, type: [schema.type, 'null'] });
const ref = (name: keyof typeof schemas): Schema => ({ $ref: `#/components/schemas/${name}` });

/** Every field is always present, except the `optional` ones. */
const object = (properties: Record<string, Schema>, optional: string[] = []): Schema => ({
  type: 'object',
  required: Object.keys(properties).filter((name) => !optional.includes(name)),
  properties,
});

/** What a route's Zod schema takes from the caller, as JSON Schema. */
function fromZod(schema: z.ZodType): Schema {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, {
    io: 'input',
    // Only fills the page: the regex behind a `format`, and the limits of a
    // JavaScript number that Zod gives every integer.
    override: ({ jsonSchema }) => {
      if (jsonSchema.format) delete jsonSchema.pattern;
      if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
    },
  });
  return rest;
}

const body = (schema: z.ZodType): Body => ({
  required: true,
  content: { 'application/json': { schema: fromZod(schema) } },
});

function queryFrom(schema: z.ZodType): Parameter[] {
  const { properties, required = [] } = fromZod(schema) as {
    properties: Record<string, Schema>;
    required?: string[];
  };
  return Object.entries(properties).map(([name, field]) => ({
    name,
    in: 'query',
    required: required.includes(name),
    schema: field,
  }));
}

const pathId = (name: string): Parameter => ({ name, in: 'path', required: true, schema: id });

const json = (description: string, schema: Schema): Answer => ({
  description,
  content: { 'application/json': { schema } },
});

const error = (description: string): Answer => json(description, ref('Error'));

// ============================================================================
// SHARED SHAPES
// ============================================================================

const accountRole = { ...orNull(text), description: '`super_admin` or `user`.' };
const orgRole = choice(['OWNER', 'ADMIN', 'MEMBER']);
const invitedRole = choice(['ADMIN', 'MEMBER']);
const orgPlan = choice(['FREE', 'STARTER', 'PRO', 'ENTERPRISE']);
const planId = choice(['free', 'starter', 'pro']);
const planPriceIds = orNull(object({ monthly: text }));
const billingProvider = choice(['stripe', 'paddle', 'polar']);
const notificationType = choice(['info', 'warning', 'error', 'success']);
const contactStatus = choice(['unread', 'read', 'replied', 'archived']);
const subscriberStatus = choice(['pending', 'active', 'unsubscribed']);
const migrationStatus = choice(['pending', 'applied', 'failed']);
const jobStatuses = ['running', 'succeeded', 'failed'];
const crawlerCategories = ['ai-training', 'ai-search', 'search'];
const alwaysTrue = { type: 'boolean', const: true };

const schemas = {
  Error: object(
    {
      error: { type: 'string', description: 'What went wrong: a sentence or a short code.' },
      message: { type: 'string', description: 'A sentence that explains the code.' },
    },
    ['message']
  ),
  MfaRequired: {
    description:
      'This session must pass a second factor first. Send a code to `POST /api/auth/two-factor/verify-totp`, then try again.',
    ...object({
      error: { type: 'string', const: 'mfa_required' },
      current_aal: { type: 'string', const: 'aal1' },
      aal_required: { type: 'string', const: 'aal2' },
      mfa_enrolled: {
        type: 'boolean',
        description: 'Whether two-factor authentication is set up for your account.',
      },
      message: text,
    }),
  },
  TooManyRequests: object(
    {
      error: text,
      retryAfter: { type: 'integer', description: 'Seconds until you can try again.' },
    },
    ['retryAfter']
  ),
  Success: object({ success: alwaysTrue }),
  Pagination: object({ page: integer, limit: integer, total: integer, totalPages: integer }),
  Organization: object({
    id,
    name: text,
    slug: text,
    plan: orgPlan,
    created_at: time,
    updated_at: time,
  }),
  Notification: object(
    {
      id,
      title: text,
      message: orNull(text),
      type: notificationType,
      dismissible: flag,
      action: object({ label: text, url: text }),
      createdAt: time,
    },
    ['action']
  ),
  AdminNotification: object({
    id,
    title: text,
    message: orNull(text),
    type: notificationType,
    visibility: choice(['all', 'authenticated', 'public']),
    dismissible: flag,
    organizationId: orNull(id),
    startsAt: orNull(time),
    endsAt: orNull(time),
    actionLabel: orNull(text),
    actionUrl: orNull(text),
    isActive: flag,
  }),
  Theme: {
    type: 'object',
    description: 'The fields someone has set. Every other field has its default.',
    properties: {
      ...Object.fromEntries(
        THEME_COLORS.map((name) => [name, { type: 'string', pattern: HEX_COLOR.source }])
      ),
      radius: choice(RADII),
      smoothScrollEnabled: flag,
      smoothScrollIntensity: { type: 'number', minimum: 0, maximum: 100 },
      navigation: choice(NAVIGATIONS),
    },
  },
  JobRun: object({
    id,
    job_name: text,
    status: choice(jobStatuses),
    started_at: time,
    finished_at: orNull(time),
    duration_ms: orNull(integer),
    result: orNull(text),
    error: orNull(text),
    created_at: time,
  }),
} satisfies Record<string, Schema>;

// ============================================================================
// SHARED ANSWERS
// ============================================================================

const signedIn: Operation['security'] = [{ sessionCookie: [] }];
/** Works without a session, and does more or something else with one. */
const signedInOrNot: Operation['security'] = [{}, { sessionCookie: [] }];

const errorOrMfa = { anyOf: [ref('Error'), ref('MfaRequired')] };

const done = json('Done.', ref('Success'));
const invalidBody = error('The body is not valid. `error` says why.');
const invalidQuery = error('A query parameter is not valid.');
const notSignedIn = error('You are not signed in.');
const notSuperAdmin = json(
  'You are not a super admin, or this session has not passed a second factor.',
  errorOrMfa
);
const noOrganization = error('There is no such organization, or you do not belong to it.');
const noInvitation = error('There is no such invitation for you, or it has expired.');
const verifyFirst = error('Verify your email address first.');
const notAnId = error('`id` is not a UUID. An unknown UUID gets a 200.');
const failed = error('Something went wrong on the server.');

const adminErrors = { 401: notSignedIn, 403: notSuperAdmin, 500: failed };
const billingErrors = {
  400: invalidBody,
  401: notSignedIn,
  403: json(
    'You are not the owner or an admin of the organization, or this session has not passed a second factor.',
    errorOrMfa
  ),
  429: json('You tried 20 times within 15 minutes.', ref('TooManyRequests')),
  500: failed,
  503: error('Billing is not set up.'),
};

const whileMfaRequired =
  'While the app requires two-factor authentication, this session must have passed a second factor.';
const forOrganizations =
  'For an organization, set `type` to `organization` and send its `organizationId`. You must be its owner or an admin.';

// ============================================================================
// INTRODUCTION
// ============================================================================

const introduction = [
  '**Sign in first.** Send `email` and `password` as JSON to `POST /api/auth/sign-in/email`. The answer sets a session cookie, and every later request must carry it. There is no bearer token. If the answer says `twoFactorRedirect`, keep its cookies and send the `code` from your authenticator app to `POST /api/auth/two-factor/verify-totp`. If the app uses Cloudflare Turnstile, signing in also needs its token in the `x-captcha-response` header. Everything under `/api/auth` belongs to Better Auth and is described in [its documentation](https://www.better-auth.com/docs).',
  '**Try it from this page.** Sign in to the app in this browser. Requests you send from this page then use your session.',
  '**Writes need an `Origin`.** A request that is not a GET and carries a cookie needs an `Origin` header with the address of the app, or the answer is 403. A browser adds the header by itself. A script has to set it.',
  '**Super admins.** Their routes need a session that has passed a second factor: a code from an authenticator app, a backup code or a passkey.',
  '**Errors.** An error is JSON with an `error` field. Most routes can also answer 413 (a body over 10 MB), 429 (too many requests), 500 (something failed), 503 (the server is starting) and 504 (no answer after 30 seconds, as plain text).',
].join('\n\n');

const tags = [
  { name: 'Account', description: 'Your own account.' },
  { name: 'Organizations', description: 'Organizations, their members and their invitations.' },
  { name: 'Invitations', description: 'The invitations you received.' },
  { name: 'Notifications', description: 'Messages the app shows on its pages.' },
  { name: 'Files', description: 'Uploads and downloads.' },
  { name: 'Billing', description: 'Plans, subscriptions and payment.' },
  { name: 'Contact and newsletter', description: 'The public forms.' },
  { name: 'App settings', description: 'Settings, theme and setup of the app.' },
  { name: 'Admin: accounts', description: 'Users, organizations and the audit log.' },
  { name: 'Admin: messages', description: 'Notifications, contact messages and the newsletter.' },
  { name: 'Admin: monitoring', description: 'Numbers, health and background jobs.' },
  { name: 'Webhooks', description: 'Called by other services.' },
  { name: 'Health', description: 'For load balancers and monitoring.' },
] as const;

// ============================================================================
// ROUTES
// ============================================================================

const paths: Record<string, Partial<Record<'get' | 'post' | 'patch' | 'delete', Operation>>> = {
  // Account
  '/api/v1/me': {
    get: {
      tags: ['Account'],
      summary: 'Get your account and organizations',
      security: signedIn,
      responses: {
        200: json(
          'You, and your role in each of your organizations.',
          object({
            user: object(
              {
                id,
                email: text,
                name: text,
                avatar: { type: 'string', description: 'The address of the picture.' },
                emailVerified: flag,
                role: accountRole,
              },
              ['name', 'avatar']
            ),
            memberships: list(object({ id, role: orgRole, organization: ref('Organization') })),
          })
        ),
        401: notSignedIn,
        500: failed,
      },
    },
    delete: {
      tags: ['Account'],
      summary: 'Delete your account',
      description: `You must have signed in within the last 10 minutes. ${whileMfaRequired} If you are the only owner of an organization with other members, hand it over first. Organizations where you are the only member are deleted too. Your own subscription and theirs are cancelled. Files you uploaded stay in storage. A super admin cannot use this route.`,
      security: signedIn,
      responses: {
        200: done,
        400: error('You are the only owner of an organization that has other members.'),
        401: notSignedIn,
        403: json(
          'You signed in too long ago (`reauth_required`), this session has not passed a second factor, or you are a super admin.',
          errorOrMfa
        ),
        500: failed,
      },
    },
  },

  // Organizations
  '/api/v1/organizations': {
    get: {
      tags: ['Organizations'],
      summary: 'List your organizations',
      security: signedIn,
      responses: {
        200: json(
          'The organizations you belong to.',
          object({ organizations: list(ref('Organization')) })
        ),
        401: notSignedIn,
        500: failed,
      },
    },
    post: {
      tags: ['Organizations'],
      summary: 'Create an organization',
      description: 'You become its owner. You can own at most 10 organizations.',
      security: signedIn,
      requestBody: body(createOrganizationSchema),
      responses: {
        201: json('The new organization.', object({ organization: ref('Organization') })),
        400: error('The body is not valid, or another organization has this slug.'),
        401: notSignedIn,
        403: error('You own 10 organizations already.'),
        500: failed,
      },
    },
  },
  '/api/v1/organizations/{orgId}': {
    patch: {
      tags: ['Organizations'],
      summary: 'Rename an organization',
      description: 'For its owner and admins. Only the name can change.',
      security: signedIn,
      parameters: [pathId('orgId')],
      requestBody: body(updateOrganizationSchema),
      responses: {
        200: json('The organization.', object({ organization: ref('Organization') })),
        400: invalidBody,
        401: notSignedIn,
        403: error('You are a member, but not its owner or an admin.'),
        404: noOrganization,
        500: failed,
      },
    },
    delete: {
      tags: ['Organizations'],
      summary: 'Delete an organization',
      description: `For its owner. ${whileMfaRequired} Its subscription is cancelled at once.`,
      security: signedIn,
      parameters: [pathId('orgId')],
      responses: {
        200: done,
        400: error('It is your only organization. Create another one first.'),
        401: notSignedIn,
        403: json(
          'You are not its owner, or this session has not passed a second factor.',
          errorOrMfa
        ),
        404: noOrganization,
        500: failed,
        502: error(
          'The payment provider did not cancel the subscription, so the organization was not deleted.'
        ),
      },
    },
  },
  '/api/v1/organizations/{orgId}/members': {
    get: {
      tags: ['Organizations'],
      summary: 'List members and open invitations',
      description:
        'For members. Only the owner and admins see the invitations. For everyone else that list is empty.',
      security: signedIn,
      parameters: [pathId('orgId')],
      responses: {
        200: json(
          'The members and the open invitations.',
          object({
            members: list(
              object({
                id,
                role: orgRole,
                createdAt: time,
                user: orNull(object({ id, email: text, name: orNull(text), avatar: orNull(text) })),
              })
            ),
            invitations: list(object({ id, email: text, role: invitedRole, expiresAt: time })),
          })
        ),
        401: notSignedIn,
        404: noOrganization,
        500: failed,
      },
    },
    post: {
      tags: ['Organizations'],
      summary: 'Invite someone by email',
      description:
        'For its owner and admins. The person joins by accepting the invitation, which is open for 7 days. The answer is the same whether or not the email address has an account or is a member already.',
      security: signedIn,
      parameters: [pathId('orgId')],
      requestBody: body(addMemberSchema),
      responses: {
        202: json('Accepted.', object({ invited: alwaysTrue })),
        400: invalidBody,
        401: notSignedIn,
        403: error('You are not its owner or an admin, or there is no such organization.'),
        429: json('You sent 20 invitations within an hour.', ref('TooManyRequests')),
        500: failed,
      },
    },
  },
  '/api/v1/organizations/{orgId}/members/{userId}': {
    patch: {
      tags: ['Organizations'],
      summary: "Change a member's role",
      description:
        'For its owner and admins. Only the owner can give someone the `OWNER` role, and becomes an admin by doing so. While the app requires two-factor authentication, that needs a session that has passed a second factor.',
      security: signedIn,
      parameters: [pathId('orgId'), pathId('userId')],
      requestBody: body(updateMemberRoleSchema),
      responses: {
        200: json('The role the member has.', object({ success: alwaysTrue, role: orgRole })),
        400: error('The body is not valid, or you tried to change your own role.'),
        401: notSignedIn,
        403: json(
          'You may not change this role, or this session has not passed a second factor.',
          errorOrMfa
        ),
        404: error('There is no such organization or member, or you do not belong to it.'),
        500: failed,
      },
    },
    delete: {
      tags: ['Organizations'],
      summary: 'Remove a member, or leave',
      description:
        'With your own `userId` you leave the organization. The owner can remove admins and members, an admin only members.',
      security: signedIn,
      parameters: [pathId('orgId'), pathId('userId')],
      responses: {
        200: done,
        400: error('You are the only owner. Hand over ownership before you leave.'),
        401: notSignedIn,
        403: error('You may not remove this person.'),
        404: error('There is no such organization or member, or you do not belong to it.'),
        500: failed,
      },
    },
  },
  '/api/v1/organizations/{orgId}/invitations/{invitationId}': {
    delete: {
      tags: ['Organizations'],
      summary: 'Cancel an invitation',
      description: 'For its owner and admins.',
      security: signedIn,
      parameters: [pathId('orgId'), pathId('invitationId')],
      responses: {
        204: { description: 'The invitation is cancelled.' },
        401: notSignedIn,
        404: error('There is no such invitation, or you are not its owner or an admin.'),
        500: failed,
      },
    },
  },

  // Invitations
  '/api/v1/invitations': {
    get: {
      tags: ['Invitations'],
      summary: 'List your invitations',
      description: 'Invitations to your email address that have not expired.',
      security: signedIn,
      responses: {
        200: json(
          'Your open invitations.',
          object({
            invitations: list(
              object({
                id,
                role: invitedRole,
                expiresAt: time,
                organizationName: text,
              })
            ),
            verifyEmail: {
              type: 'boolean',
              description:
                'True when you must verify your email address first. The list is then empty.',
            },
          })
        ),
        401: notSignedIn,
        500: failed,
      },
    },
  },
  '/api/v1/invitations/{id}/accept': {
    post: {
      tags: ['Invitations'],
      summary: 'Accept an invitation',
      security: signedIn,
      parameters: [pathId('id')],
      responses: {
        200: json('The organization you joined.', object({ organizationId: id })),
        401: notSignedIn,
        403: verifyFirst,
        404: noInvitation,
        500: failed,
      },
    },
  },
  '/api/v1/invitations/{id}/decline': {
    post: {
      tags: ['Invitations'],
      summary: 'Decline an invitation',
      security: signedIn,
      parameters: [pathId('id')],
      responses: {
        200: done,
        401: notSignedIn,
        403: verifyFirst,
        404: noInvitation,
        500: failed,
      },
    },
  },

  // Notifications
  '/api/v1/notifications': {
    get: {
      tags: ['Notifications'],
      summary: 'List notifications',
      description:
        'Open to everyone. With a session you get the notifications for you, without the ones you dismissed. Without a session you get the ones for visitors.',
      security: signedInOrNot,
      responses: {
        200: json(
          'The notifications to show, newest first.',
          object({ notifications: list(ref('Notification')) })
        ),
        500: failed,
      },
    },
  },
  '/api/v1/notifications/{notificationId}/dismiss': {
    post: {
      tags: ['Notifications'],
      summary: 'Dismiss a notification',
      description: 'Takes it out of your list.',
      security: signedIn,
      parameters: [pathId('notificationId')],
      responses: {
        200: done,
        400: error('This notification cannot be dismissed.'),
        401: notSignedIn,
        404: error('There is no such notification for you.'),
        500: failed,
      },
    },
  },

  // Files
  '/api/v1/files/presign': {
    post: {
      tags: ['Files'],
      summary: 'Get an upload address',
      description:
        'Send the file to `url` with a PUT request and the given `headers` within 5 minutes. An `avatar` is a JPEG, PNG, GIF or WebP image of at most 2 MB. A `private` file can also be a PDF, plain text or CSV, and be up to 10 MB.',
      security: signedIn,
      requestBody: body(presignSchema),
      responses: {
        200: json(
          'Where to send the file.',
          object({
            key: { type: 'string', description: 'The name of the file in storage.' },
            url: { type: 'string', description: 'The signed address to send the file to.' },
            expiresIn: { type: 'integer', description: 'Seconds until `url` stops working.' },
            headers: object({ 'Content-Type': text, 'Content-Length': text }),
            fileUrl: { type: 'string', description: 'Where the app serves the file afterwards.' },
          })
        ),
        400: error('`invalid_body`, `size_not_allowed` or `type_not_allowed`.'),
        401: notSignedIn,
        429: json('You asked for 30 addresses within 10 minutes.', ref('TooManyRequests')),
        500: failed,
        503: error('File storage is not set up (`storage_not_configured`).'),
      },
    },
  },
  '/api/files/{folder}/{userId}/{file}': {
    get: {
      tags: ['Files'],
      summary: 'Open a file',
      description:
        'Redirects to a signed address that works for 5 minutes. Avatars are open to everyone. A private file is only for the person who uploaded it.',
      security: signedInOrNot,
      parameters: [
        { name: 'folder', in: 'path', required: true, schema: choice(['avatars', 'private']) },
        pathId('userId'),
        {
          name: 'file',
          in: 'path',
          required: true,
          description: 'The file name, such as the last part of `fileUrl`.',
          schema: text,
        },
      ],
      responses: {
        302: { description: 'The signed address is in the `Location` header.' },
        404: {
          description: 'There is no such file, or it is not yours.',
          content: { 'text/plain': { schema: text } },
        },
      },
    },
  },

  // Billing
  '/api/v1/billing/status': {
    get: {
      tags: ['Billing'],
      summary: 'Check whether billing is set up',
      description: 'Open to everyone.',
      responses: {
        200: json(
          'The payment provider, and whether it is set up.',
          object({
            configured: flag,
            provider: billingProvider,
            envVars: {
              ...list(text),
              description: 'The variables that hold the API key and the webhook secret.',
            },
          })
        ),
      },
    },
  },
  '/api/v1/billing/prices': {
    get: {
      tags: ['Billing'],
      summary: 'List plans and prices',
      description: 'Open to everyone. The plans come from `src/shared/pricing.ts`.',
      responses: {
        200: json(
          'The plans.',
          object({
            configured: flag,
            provider: billingProvider,
            plans: list(
              object(
                {
                  id: planId,
                  name: text,
                  description: text,
                  price: object({ monthly: { type: 'integer', description: 'In cents.' } }),
                  features: list(object({ text, included: flag })),
                  limits: {
                    ...object({
                      members: integer,
                      organizations: integer,
                      apiRequestsPerMinute: integer,
                    }),
                    description: '0 means no limit.',
                  },
                  popular: flag,
                  stripePriceIds: { ...planPriceIds, description: 'The same as `priceIds`.' },
                  priceIds: {
                    ...planPriceIds,
                    description: 'The `priceId` for a checkout. Null for a plan nobody can buy.',
                  },
                },
                ['popular']
              )
            ),
          })
        ),
      },
    },
  },
  '/api/v1/billing/subscription': {
    get: {
      tags: ['Billing'],
      summary: 'Get a subscription',
      description: `Your own, or that of an organization. ${forOrganizations}`,
      security: signedIn,
      parameters: [
        {
          name: 'type',
          in: 'query',
          schema: { ...choice(['user', 'organization']), default: 'user' },
        },
        {
          name: 'organizationId',
          in: 'query',
          description: 'Needed when `type` is `organization`.',
          schema: id,
        },
      ],
      responses: {
        200: json(
          'The newest subscription that is active or on trial.',
          object({
            subscription: orNull(
              object({
                id,
                status: choice(['active', 'trialing']),
                priceId: text,
                planId,
                currentPeriodEnd: orNull(time),
                cancelAtPeriodEnd: flag,
                product: orNull(object({ id: text, name: text })),
                price: orNull(
                  object({
                    id: text,
                    unitAmount: {
                      type: 'integer',
                      description: 'In the smallest unit of the currency, such as cents.',
                    },
                    currency: text,
                    interval: { type: 'string', description: 'Such as `month` or `year`.' },
                  })
                ),
              })
            ),
            status: {
              ...choice(['active', 'trialing', 'none']),
              description: '`none` when there is no subscription.',
            },
          })
        ),
        400: error('`type` is not valid, or `organizationId` is missing.'),
        401: notSignedIn,
        403: error('You are not the owner or an admin of this organization.'),
        500: failed,
        503: error('Billing is not set up.'),
      },
    },
  },
  '/api/v1/billing/checkout': {
    post: {
      tags: ['Billing'],
      summary: 'Start a checkout',
      description: `Answers with the address of the payment page. ${forOrganizations} ${whileMfaRequired} \`successUrl\` and \`cancelUrl\` must be on the address of the app. Otherwise the customer comes back to the billing page.`,
      security: signedIn,
      requestBody: body(checkoutSchema),
      responses: {
        200: json(
          'Send the customer to `url`.',
          object({ sessionId: text, url: text }, ['sessionId'])
        ),
        ...billingErrors,
      },
    },
  },
  '/api/v1/billing/setup': {
    post: {
      tags: ['Billing'],
      summary: 'Add a payment method',
      description: `Works with Stripe only. Answers with the address of a page that saves a card and charges nothing. ${forOrganizations} ${whileMfaRequired}`,
      security: signedIn,
      requestBody: body(setupSchema),
      responses: {
        200: json('Send the customer to `url`.', object({ sessionId: text, url: orNull(text) })),
        ...billingErrors,
        501: error('The payment provider is not Stripe.'),
      },
    },
  },
  '/api/v1/billing/portal': {
    post: {
      tags: ['Billing'],
      summary: 'Open the billing portal',
      description: `Answers with the address of the provider's page where the customer changes or cancels a subscription. ${forOrganizations} ${whileMfaRequired} \`returnUrl\` must be on the address of the app. Otherwise the customer comes back to the billing page.`,
      security: signedIn,
      requestBody: body(portalSchema),
      responses: {
        200: json('Send the customer to `url`.', object({ url: text })),
        ...billingErrors,
        404: error('There is no billing account yet. Start a checkout first.'),
      },
    },
  },

  // Contact and newsletter
  '/api/v1/contact/submit': {
    post: {
      tags: ['Contact and newsletter'],
      summary: 'Send a contact message',
      description:
        'Open to everyone. Leave out `website`: people never see that field, so a message that fills it in comes from a bot and is refused.',
      requestBody: body(contactSchema),
      responses: {
        200: done,
        400: invalidBody,
        429: json('You sent 5 messages within 15 minutes.', ref('TooManyRequests')),
        500: failed,
      },
    },
  },
  '/api/v1/newsletter/subscribe': {
    post: {
      tags: ['Contact and newsletter'],
      summary: 'Subscribe to the newsletter',
      description:
        'Open to everyone. Someone new gets an email with a link to confirm. The answer is the same for an email address that is on the list already.',
      requestBody: body(subscribeSchema),
      responses: {
        200: json('Accepted.', object({ success: alwaysTrue, message: text })),
        400: invalidBody,
        429: json(
          'You tried 10 times within 15 minutes, or this email address got 5 emails within an hour.',
          ref('TooManyRequests')
        ),
        500: failed,
      },
    },
  },
  '/api/v1/newsletter/confirm': {
    get: {
      tags: ['Contact and newsletter'],
      summary: 'Confirm a newsletter subscription',
      description: 'Open to everyone. The link in the confirmation email opens this address.',
      parameters: [{ name: 'token', in: 'query', required: true, schema: id }],
      responses: {
        302: { description: 'Confirmed. Redirects to `/?newsletter=confirmed`.' },
        400: error('The link is not valid, or was used already.'),
        500: failed,
      },
    },
  },
  '/api/v1/newsletter/unsubscribe': {
    get: {
      tags: ['Contact and newsletter'],
      summary: 'Unsubscribe from the newsletter',
      description: 'Open to everyone. The link at the end of each newsletter opens this address.',
      parameters: [
        { name: 'email', in: 'query', required: true, schema: { type: 'string', format: 'email' } },
        { name: 'token', in: 'query', required: true, schema: id },
      ],
      responses: {
        302: { description: 'Unsubscribed. Redirects to `/?newsletter=unsubscribed`.' },
        400: error('The link is not valid.'),
        500: failed,
      },
    },
  },

  // App settings
  '/api/v1/auth/settings': {
    get: {
      tags: ['App settings'],
      summary: 'Get the app settings',
      description: 'Open to everyone.',
      responses: {
        200: json(
          'The settings.',
          object({
            settings: object({
              mfaEnabled: {
                type: 'boolean',
                description: 'Whether everyone must set up two-factor authentication.',
              },
              userDocsEnabled: flag,
              apiDocsEnabled: flag,
              signUpEnabled: flag,
              turnstileSiteKey: orNull(text),
              providers: object({ google: flag, microsoft: flag }),
              magicLinkEnabled: flag,
            }),
          })
        ),
      },
    },
  },
  '/api/v1/auth/admin/settings': {
    patch: {
      tags: ['App settings'],
      summary: 'Change the app settings',
      description: 'Super admins only. A setting you leave out stays as it is.',
      security: signedIn,
      requestBody: body(updateSettingsSchema),
      responses: {
        200: done,
        400: invalidBody,
        ...adminErrors,
      },
    },
  },
  '/api/theme': {
    get: {
      tags: ['App settings'],
      summary: 'Get the theme as CSS',
      description: 'Open to everyone. Every page loads it as a stylesheet.',
      responses: {
        200: { description: 'The stylesheet.', content: { 'text/css': { schema: text } } },
        304: { description: 'It has not changed since the `ETag` you sent in `If-None-Match`.' },
      },
    },
  },
  '/api/v1/admin/theme': {
    get: {
      tags: ['App settings'],
      summary: 'Get the theme',
      description: 'Open to everyone.',
      responses: {
        200: json('The saved theme.', object({ theme: ref('Theme') })),
        500: failed,
      },
    },
    patch: {
      tags: ['App settings'],
      summary: 'Change the theme',
      description:
        'Super admins only. A field you leave out stays as it is. `null` brings its default back.',
      security: signedIn,
      requestBody: body(themeSchema),
      responses: {
        200: json(
          'The theme as it is saved.',
          object({ success: alwaysTrue, theme: ref('Theme') })
        ),
        400: json(
          'The body is not valid. `details` says which field is wrong.',
          object(
            {
              error: text,
              details: object({
                formErrors: list(text),
                fieldErrors: { type: 'object', additionalProperties: list(text) },
              }),
            },
            ['details']
          )
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/setup': {
    get: {
      tags: ['App settings'],
      summary: 'Get the setup progress',
      description: 'Super admins only. Says which features are set up.',
      security: signedIn,
      responses: {
        200: json(
          'What is set up.',
          object({
            email: flag,
            payments: flag,
            oauth: flag,
            analytics: flag,
            deployed: flag,
            billingOptOut: {
              type: 'boolean',
              description: 'Whether you chose to launch without charging.',
            },
          })
        ),
        401: notSignedIn,
        403: notSuperAdmin,
      },
    },
    patch: {
      tags: ['App settings'],
      summary: 'Choose to launch without charging',
      description: 'Super admins only.',
      security: signedIn,
      requestBody: body(setupProgressSchema),
      responses: {
        200: json('Saved.', object({ success: alwaysTrue, billingOptOut: flag })),
        400: invalidBody,
        ...adminErrors,
      },
    },
  },

  // Admin: accounts
  '/api/v1/admin/users': {
    get: {
      tags: ['Admin: accounts'],
      summary: 'List users',
      description:
        'Super admins only. `search` looks in the email address and the name. Sorting by `slug` or `plan` sorts by `created_at`.',
      security: signedIn,
      parameters: queryFrom(adminPaginationSchema),
      responses: {
        200: json(
          'One page of users.',
          object({
            users: list(
              object({
                id,
                email: text,
                name: orNull(text),
                avatar: orNull(text),
                role: accountRole,
                emailVerified: flag,
                organizationCount: integer,
                lastSignIn: orNull(time),
                createdAt: time,
              })
            ),
            pagination: ref('Pagination'),
          })
        ),
        400: invalidQuery,
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/organizations': {
    get: {
      tags: ['Admin: accounts'],
      summary: 'List all organizations',
      description:
        'Super admins only. `search` looks in the name and the slug. Sorting by `email` sorts by `created_at`.',
      security: signedIn,
      parameters: queryFrom(adminPaginationSchema),
      responses: {
        200: json(
          'One page of organizations.',
          object({
            organizations: list(
              object({
                id,
                name: text,
                slug: text,
                plan: orgPlan,
                memberCount: integer,
                createdAt: time,
                updatedAt: time,
              })
            ),
            pagination: ref('Pagination'),
          })
        ),
        400: invalidQuery,
        ...adminErrors,
      },
    },
  },
  '/api/v1/auth/admin/locked-accounts': {
    get: {
      tags: ['Admin: accounts'],
      summary: 'List locked accounts',
      description: 'Super admins only. Email addresses with too many failed sign-ins.',
      security: signedIn,
      responses: {
        200: json(
          'The locked accounts.',
          object({
            lockedAccounts: list(
              object({ email: text, attemptCount: integer, firstAttempt: time, lastAttempt: time })
            ),
          })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/auth/admin/unlock-account': {
    post: {
      tags: ['Admin: accounts'],
      summary: 'Unlock an account',
      description: 'Super admins only. Forgets the failed sign-ins of this email address.',
      security: signedIn,
      requestBody: body(unlockAccountSchema),
      responses: {
        200: done,
        400: invalidBody,
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/audit-log': {
    get: {
      tags: ['Admin: accounts'],
      summary: 'Read the audit log',
      description:
        'Super admins only. Newest first. `user` is an account id or an email address, and finds what that account did and what was done to it. `from` is included, `to` is not.',
      security: signedIn,
      parameters: queryFrom(auditLogQuerySchema),
      responses: {
        200: json(
          'One page of events.',
          object({
            events: list(
              object({
                id,
                occurredAt: time,
                type: choice(AUDIT_EVENT_TYPES),
                actorUserId: orNull(id),
                actorEmail: orNull(text),
                subjectUserId: orNull(id),
                subjectEmail: orNull(text),
                organizationId: orNull(id),
                ip: orNull(text),
                userAgent: orNull(text),
                metadata: { type: 'object', description: 'Details that depend on the type.' },
              })
            ),
            pagination: ref('Pagination'),
          })
        ),
        400: invalidQuery,
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/forwardauth-cookie': {
    post: {
      tags: ['Admin: accounts'],
      summary: 'Open the admin tools',
      description:
        'Super admins only. Sets a cookie that lets this browser into the tools under `/admin/` for one hour.',
      security: signedIn,
      responses: {
        204: { description: 'The cookie is set.' },
        ...adminErrors,
      },
    },
    delete: {
      tags: ['Admin: accounts'],
      summary: 'Close the admin tools',
      description:
        'Removes the cookie for the tools under `/admin/` and ends its access at once. Works without a session.',
      security: signedInOrNot,
      responses: { 204: { description: 'The cookie is gone.' } },
    },
  },

  // Admin: messages
  '/api/v1/admin/notifications': {
    get: {
      tags: ['Admin: messages'],
      summary: 'List all notifications',
      description: 'Super admins only. Newest first, including the ones that are switched off.',
      security: signedIn,
      responses: {
        200: json(
          'All notifications.',
          object({
            notifications: list({
              allOf: [
                ref('AdminNotification'),
                object({ createdBy: orNull(id), createdAt: time, updatedAt: time }),
              ],
            }),
          })
        ),
        ...adminErrors,
      },
    },
    post: {
      tags: ['Admin: messages'],
      summary: 'Create a notification',
      description:
        'Super admins only. `visibility` is `all`, `authenticated` (people with a session) or `public` (visitors without one). With an `organizationId` only its members see it.',
      security: signedIn,
      requestBody: body(createNotificationSchema),
      responses: {
        201: json(
          'The new notification.',
          object({
            notification: { allOf: [ref('AdminNotification'), object({ createdAt: time })] },
          })
        ),
        400: invalidBody,
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/notifications/{notificationId}': {
    patch: {
      tags: ['Admin: messages'],
      summary: 'Change a notification',
      description: 'Super admins only. A field you leave out stays as it is.',
      security: signedIn,
      parameters: [pathId('notificationId')],
      requestBody: body(updateNotificationSchema),
      responses: {
        200: json(
          'The notification.',
          object({
            notification: { allOf: [ref('AdminNotification'), object({ updatedAt: time })] },
          })
        ),
        400: invalidBody,
        ...adminErrors,
        404: error('There is no such notification.'),
      },
    },
    delete: {
      tags: ['Admin: messages'],
      summary: 'Delete a notification',
      description: 'Super admins only.',
      security: signedIn,
      parameters: [pathId('notificationId')],
      responses: { 200: done, ...adminErrors },
    },
  },
  '/api/v1/admin/contact': {
    get: {
      tags: ['Admin: messages'],
      summary: 'List contact messages',
      description: 'Super admins only. Newest first.',
      security: signedIn,
      parameters: [
        {
          name: 'page',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 1_000_000, default: 1 },
        },
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
        },
        { name: 'status', in: 'query', schema: contactStatus },
      ],
      responses: {
        200: json(
          'One page of messages.',
          object({
            submissions: list(
              object({
                id,
                name: text,
                email: text,
                subject: text,
                message: text,
                status: contactStatus,
                created_at: time,
                updated_at: time,
              })
            ),
            total: integer,
            page: integer,
            limit: integer,
          })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/contact/{id}': {
    patch: {
      tags: ['Admin: messages'],
      summary: 'Set the status of a contact message',
      description: 'Super admins only.',
      security: signedIn,
      parameters: [pathId('id')],
      requestBody: body(updateStatusSchema),
      responses: {
        200: done,
        400: invalidBody,
        ...adminErrors,
        404: notAnId,
      },
    },
    delete: {
      tags: ['Admin: messages'],
      summary: 'Delete a contact message',
      description: 'Super admins only.',
      security: signedIn,
      parameters: [pathId('id')],
      responses: {
        200: done,
        ...adminErrors,
        404: notAnId,
      },
    },
  },
  '/api/v1/admin/newsletter': {
    get: {
      tags: ['Admin: messages'],
      summary: 'List newsletter subscribers',
      description:
        'Super admins only. Newest first. `search` looks in the email address and the name.',
      security: signedIn,
      parameters: [
        {
          name: 'page',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 1_000_000, default: 1 },
        },
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        },
        { name: 'status', in: 'query', schema: subscriberStatus },
        { name: 'search', in: 'query', schema: text },
      ],
      responses: {
        200: json(
          'One page of subscribers.',
          object({
            subscribers: list(
              object({
                id,
                email: text,
                name: orNull(text),
                status: subscriberStatus,
                confirmation_token: {
                  ...orNull(id),
                  description: 'The `token` in the links to confirm and to unsubscribe.',
                },
                subscribed_at: orNull(time),
                unsubscribed_at: orNull(time),
                created_at: time,
                updated_at: time,
              })
            ),
            total: integer,
            page: integer,
            limit: integer,
          })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/newsletter/{id}': {
    delete: {
      tags: ['Admin: messages'],
      summary: 'Delete a newsletter subscriber',
      description: 'Super admins only.',
      security: signedIn,
      parameters: [pathId('id')],
      responses: {
        200: done,
        ...adminErrors,
        404: notAnId,
      },
    },
  },
  '/api/v1/admin/newsletter/stats': {
    get: {
      tags: ['Admin: messages'],
      summary: 'Count newsletter subscribers',
      description: 'Super admins only.',
      security: signedIn,
      responses: {
        200: json(
          'The number of subscribers by status.',
          object({ total: integer, active: integer, pending: integer, unsubscribed: integer })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/newsletter/export': {
    get: {
      tags: ['Admin: messages'],
      summary: 'Download the active subscribers',
      description: 'Super admins only.',
      security: signedIn,
      responses: {
        200: {
          description:
            'A CSV file with the columns `email`, `name`, `status`, `subscribed_at` and `created_at`.',
          content: { 'text/csv': { schema: text } },
        },
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/newsletter/send': {
    post: {
      tags: ['Admin: messages'],
      summary: 'Send a newsletter',
      description:
        'Super admins only. Sends one email to each active subscriber, with a link to unsubscribe, and answers after the last one. With many subscribers the answer can be a 504 while the emails still go out, so do not send again. If email is not set up, no email goes out and `sent` still counts every subscriber.',
      security: signedIn,
      requestBody: body(sendNewsletterSchema),
      responses: {
        200: json(
          'How many emails were sent.',
          object({ sent: integer, failed: integer, total: integer })
        ),
        400: error('The body is not valid, or there are no active subscribers.'),
        ...adminErrors,
      },
    },
  },

  // Admin: monitoring
  '/api/v1/admin/stats': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'Count users and organizations',
      description:
        'Super admins only. Months are calendar months in UTC, except for active users: they signed in within the last 30 days, or in the 30 days before that for `activeLastMonth`. A count that could not be read is 0.',
      security: signedIn,
      responses: {
        200: json(
          'The counts.',
          object({
            users: object({
              total: integer,
              newThisMonth: integer,
              newLastMonth: integer,
              activeThisMonth: integer,
              activeLastMonth: integer,
              weeklySignups: {
                ...list(object({ week: text, count: integer })),
                description: 'The last six weeks, from `W1` (the oldest) to `W6`.',
              },
            }),
            orgs: object({ total: integer, newThisMonth: integer, newLastMonth: integer }),
          })
        ),
        401: notSignedIn,
        403: notSuperAdmin,
      },
    },
  },
  '/api/v1/admin/performance': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'Get server and service health',
      description: 'Super admins only.',
      security: signedIn,
      responses: {
        200: json(
          'The app process, its disk, and the services it talks to.',
          object({
            server: object({
              uptimeSeconds: integer,
              memoryMB: object({ rss: integer, heapUsed: integer, heapTotal: integer }),
              disk: orNull(
                object({
                  usedGB: { type: 'number' },
                  totalGB: { type: 'number' },
                  usedPercent: integer,
                })
              ),
              nodeVersion: text,
              platform: text,
            }),
            services: object({
              healthy: { type: 'integer', description: 'How many of them are healthy.' },
              total: integer,
              avgLatencyMs: integer,
              items: list(
                object({
                  name: text,
                  latencyMs: integer,
                  status: choice(['healthy', 'unhealthy']),
                })
              ),
            }),
          })
        ),
        401: notSignedIn,
        403: notSuperAdmin,
      },
    },
  },
  '/api/v1/admin/host-maintenance': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'Check whether servers need a restart',
      description: 'Super admins only.',
      security: signedIn,
      responses: {
        200: json(
          'The servers, and whether an update waits for a restart.',
          object({
            runtime: choice(['compose', 'kubernetes', 'none']),
            envName: orNull(text),
            rebootRequired: flag,
            since: orNull(time),
            servers: list(
              object({
                name: text,
                reporting: {
                  type: 'boolean',
                  description: 'False when the server has not reported its state.',
                },
                rebootRequired: flag,
                since: orNull(time),
                packages: list(text),
              })
            ),
          })
        ),
        401: notSignedIn,
        403: notSuperAdmin,
        503: error('The state of the servers could not be read.'),
      },
    },
  },
  '/api/v1/admin/security-events': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'Count security events by minute',
      description:
        'Super admins only. The last hour: wrong passwords, and requests that got a 429, a 401 or a 403.',
      security: signedIn,
      responses: {
        200: json(
          'One count for each minute.',
          object({
            minutes: {
              ...list(time),
              description: 'The start of each minute, oldest first. The last one is still running.',
            },
            counts: {
              ...object(Object.fromEntries(SECURITY_EVENT_KINDS.map((k) => [k, list(integer)]))),
              description: 'Each list has one number for each entry of `minutes`.',
            },
          })
        ),
        401: notSignedIn,
        403: notSuperAdmin,
        503: error('The events could not be read.'),
      },
    },
  },
  '/api/v1/admin/crawlers': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'Count visits by AI and search crawlers',
      description:
        'Super admins only. `days` is how far to look back. `errors` counts the visits that got a 5xx answer.',
      security: signedIn,
      parameters: [
        {
          name: 'days',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
        },
      ],
      responses: {
        200: json(
          'The visits by crawler, by day and by page.',
          object({
            windowDays: integer,
            totals: list(
              object({
                crawler: text,
                operator: text,
                category: choice(crawlerCategories),
                hits: integer,
                errors: integer,
              })
            ),
            daily: list(
              object({
                day: { type: 'string', format: 'date' },
                hits: integer,
                byCategory: object(
                  Object.fromEntries(crawlerCategories.map((name) => [name, integer]))
                ),
              })
            ),
            topPaths: {
              ...list(object({ path: text, hits: integer, errors: integer, crawlers: list(text) })),
              description: 'The 10 pages with the most visits.',
            },
          })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/jobs': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'List background jobs',
      description: 'Super admins only. `history` is the latest 100 runs of all jobs.',
      security: signedIn,
      responses: {
        200: json(
          'The jobs and their latest runs.',
          object({
            jobs: list(
              object({
                name: text,
                schedule: { ...orNull(text), description: 'A cron expression.' },
                active: orNull(flag),
                lastRun: orNull(time),
                lastStatus: {
                  ...choice([...jobStatuses, 'unknown']),
                  description: '`unknown` when `history` has no run of this job.',
                },
                lastResult: orNull(text),
                lastError: orNull(text),
                runCount: { type: 'integer', description: 'Its runs in `history`.' },
              })
            ),
            history: list(ref('JobRun')),
          })
        ),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/jobs/history': {
    get: {
      tags: ['Admin: monitoring'],
      summary: 'List the runs of background jobs',
      description: 'Super admins only. Newest first.',
      security: signedIn,
      parameters: [
        { name: 'jobName', in: 'query', description: 'Only the runs of this job.', schema: text },
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        },
      ],
      responses: {
        200: json('The runs.', object({ history: list(ref('JobRun')) })),
        ...adminErrors,
      },
    },
  },
  '/api/v1/admin/jobs/trigger': {
    post: {
      tags: ['Admin: monitoring'],
      summary: 'Run a background job',
      description: 'Super admins only. Answers when the job is finished.',
      security: signedIn,
      requestBody: {
        required: true,
        content: {
          'application/json': { schema: object({ jobName: choice(TRIGGERABLE_JOBS) }) },
        },
      },
      responses: {
        200: done,
        400: error('The body is not valid, or this job cannot be run by hand.'),
        ...adminErrors,
        500: error('The job failed.'),
      },
    },
  },

  // Webhooks
  '/api/webhooks/billing': {
    post: {
      tags: ['Webhooks'],
      summary: 'Receive an event from the payment provider',
      description:
        'Stripe, Paddle or Polar calls this address, and signs the body exactly as it sends it. Stripe puts the signature in `stripe-signature`, Paddle in `paddle-signature`, and Polar in `webhook-id`, `webhook-timestamp` and `webhook-signature`.',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', description: 'The event in the format of the provider.' },
          },
        },
      },
      responses: {
        200: json('The event is handled.', object({ received: alwaysTrue })),
        400: error('The signature is missing or wrong.'),
        500: error('The event could not be handled. The provider sends it again.'),
        503: error('Billing is not set up.'),
      },
    },
  },

  // Health
  '/api/health': {
    get: {
      tags: ['Health'],
      summary: 'Check that the server runs',
      description: 'Open to everyone. Does not ask the database.',
      responses: {
        200: json(
          'The server runs.',
          object(
            {
              status: { type: 'string', const: 'ok' },
              timestamp: time,
              adminReady: {
                type: 'boolean',
                description: 'Whether the first super admin can sign in.',
              },
              adminStatus: choice(['pending', 'ready', 'skipped', 'refused', 'failed']),
              migrationStatus,
              migrationError: {
                type: 'string',
                description: 'The Postgres error code of a migration that failed.',
              },
            },
            ['migrationError']
          )
        ),
      },
    },
  },
  '/api/health/ready': {
    get: {
      tags: ['Health'],
      summary: 'Check that the app is ready',
      description:
        'Open to everyone. Ready means the database answers and its migrations are applied.',
      responses: {
        200: json(
          'Ready.',
          object({
            status: { type: 'string', const: 'ready' },
            timestamp: time,
            services: object({ database: { type: 'string', const: 'connected' } }),
          })
        ),
        503: json(
          'Not ready.',
          object(
            { status: { type: 'string', const: 'not_ready' }, timestamp: time, migrationStatus },
            ['migrationStatus']
          )
        ),
      },
    },
  },
};

export const openApiSpec = {
  // 3.1, because its schemas are the JSON Schema that z.toJSONSchema writes.
  openapi: '3.1.0',
  info: {
    title: '{{PROJECT_DISPLAY_NAME}} API',
    version: '1.0.0',
    description: introduction,
  },
  // The address the page itself is on, in development and in production, so
  // the browser sends the session cookie along with a test request.
  servers: [{ url: '/', description: 'This app' }],
  tags,
  paths,
  components: {
    securitySchemes: {
      // The session cookie the auth API sets on sign-in. There is no Bearer
      // token and no access token in JSON; writes with a cookie also need a
      // matching Origin (AGENTS.md "CSRF").
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: sessionCookieName(env.SITE_URL),
        description:
          'Signing in sets it. On this page your browser sends it by itself, so there is nothing to fill in.',
      },
    },
    schemas,
  },
};
