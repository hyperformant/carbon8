import { Hono } from 'hono';
import { sanitizeError } from '../../../lib/errors';
import { readSecurityEvents } from '../../../lib/security-events';
import { requireSuperAdmin } from '../../../middleware/requireSuperAdmin';
import type { HonoVariables } from '../../../types';

const securityEventsRoutes = new Hono<{ Variables: HonoVariables }>();

securityEventsRoutes.use('*', requireSuperAdmin);

/** Wrong passwords, 429s, 401s and 403s per minute over the last hour. */
securityEventsRoutes.get('/', async (c) => {
  try {
    return c.json(await readSecurityEvents(60));
  } catch (err) {
    return c.json({ error: sanitizeError(err, 'Could not read security events') }, 503);
  }
});

export { securityEventsRoutes };
