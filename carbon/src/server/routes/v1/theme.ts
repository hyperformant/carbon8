import { eq, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { z } from 'zod';
import {
  HEX_COLOR,
  NAVIGATIONS,
  RADII,
  THEME_COLORS,
  type Theme,
  themeCss,
} from '../../../shared/theme';
import { adminDb } from '../../db/client';
import { dbErrorForLog } from '../../db/errors';
import { appSettings } from '../../db/schema';
import { logger } from '../../lib/logger';
import { contentEtag, isCurrent } from '../../lib/seo';
import { checkSuperAdmin } from '../../middleware/requireSuperAdmin';
import type { HonoVariables } from '../../types';

const themeRoutes = new Hono<{ Variables: HonoVariables }>();

// SECURITY: everyone gets these values as CSS (themeStylesheet below), so each
// field takes one tight format. Strict: a field or shape that is not in the
// list is refused, because dropping it would store less than the caller sent
// and still answer 200. null takes the saved value away: the default is back.
const colorField = z.string().regex(HEX_COLOR, 'Must be a color like #1a2b3c').nullish();
export const themeSchema = z.strictObject({
  ...(Object.fromEntries(THEME_COLORS.map((key) => [key, colorField])) as Record<
    (typeof THEME_COLORS)[number],
    typeof colorField
  >),
  radius: z.enum(RADII).nullish(),
  smoothScrollEnabled: z.boolean().nullish(),
  smoothScrollIntensity: z.number().min(0).max(100).nullish(),
  navigation: z.enum(NAVIGATIONS).nullish(),
});

/** What this process read or saved last, for when the database does not answer. */
let lastTheme: Theme = {};
let reading: Promise<Theme> | undefined;

async function queryTheme(): Promise<Theme> {
  const [row] = await adminDb
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, 'app_theme'))
    .limit(1);
  return (row?.value ?? {}) as Theme;
}

/**
 * The saved theme. Every page view asks for it, so requests that come while a
 * read runs share that read: a hung database never collects a query for each.
 */
function readTheme(): Promise<Theme> {
  if (reading) return reading;
  const read = queryTheme();
  reading = read;
  read
    .then(
      (theme) => {
        // A save since this read started is newer (see PATCH).
        if (reading === read) lastTheme = theme;
      },
      (err) => logger.error({ err: dbErrorForLog(err) }, 'Failed to read app theme')
    )
    .finally(() => {
      if (reading === read) reading = undefined;
    });
  return read;
}

/** The first paint waits for the stylesheet: with this it answers within 500 ms. */
const READ_TIMEOUT_MS = 400;

/** GET /api/theme (public). The saved theme as CSS, linked in index.html. */
export async function themeStylesheet(c: Context): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const theme = await Promise.race([
    readTheme().catch(() => lastTheme),
    new Promise<Theme>((resolve) => {
      timer = setTimeout(() => resolve(lastTheme), READ_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);

  const css = themeCss(theme);
  const etag = contentEtag(css);
  c.header('Cache-Control', 'no-cache');
  c.header('ETag', etag);
  if (isCurrent(c, etag)) return c.body(null, 304);
  return c.body(css, 200, { 'Content-Type': 'text/css; charset=utf-8' });
}

// ============================================================================
// GET / (public). Returns the current app theme.
// ============================================================================

themeRoutes.get('/', async (c): Promise<Response> => {
  try {
    return c.json({ theme: await readTheme() });
  } catch {
    // Never an empty theme: the Theme page would show the defaults as the saved colors.
    return c.json({ error: 'Failed to load theme' }, 500);
  }
});

// ============================================================================
// PATCH / (super admin only). Merges the sent fields into the app theme.
// ============================================================================

themeRoutes.patch('/', async (c) => {
  const user = c.get('user');

  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const blocked = await checkSuperAdmin(c);
  if (blocked) return blocked;

  // Validate request body. A body that is not JSON is the caller's mistake:
  // 400, as every other route answers it, not a 500 from the thrown parse.
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }
  const parsed = themeSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'Invalid theme data', details: parsed.error.flatten() }, 400);
  }

  // Merged in the database: a Theme page that has been open for a while, in
  // another tab or by another admin, undoes nothing that was saved since.
  const changes = sql`${JSON.stringify(parsed.data)}::jsonb`;

  try {
    const [row] = await adminDb
      .insert(appSettings)
      .values({ key: 'app_theme', value: sql`jsonb_strip_nulls(${changes})`, updatedBy: user.id })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: sql`jsonb_strip_nulls(${appSettings.value} || ${changes})`,
          updatedBy: user.id,
        },
      })
      .returning({ value: appSettings.value });

    const theme = row.value as Theme;
    lastTheme = theme;
    // A read still running may have missed this save: no later request shares it.
    reading = undefined;

    logger.info({ userId: user.id }, 'App theme updated');

    return c.json({ success: true, theme });
  } catch (err) {
    logger.error({ err: dbErrorForLog(err), userId: user.id }, 'Failed to save app theme');
    return c.json({ error: 'Failed to save theme' }, 500);
  }
});

export { themeRoutes };
