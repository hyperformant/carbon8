import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IconActivity } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  type Area,
  areaForPath,
  backLink,
  isCurrent,
  linksForArea,
  organizationIdInPath,
} from '@/lib/navigation';
import en from '@/locales/en.json';

/** The text of a key in en.json. */
const t = ((key: string) =>
  key
    .split('.')
    .reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], en)) as TFunction;

const AREAS: Area[] = ['app', 'settings', 'organization', 'admin'];
const grafana = {
  name: 'Grafana',
  description: 'Logs and metrics',
  icon: IconActivity,
  url: 'https://example.com/admin/grafana',
};
const links = (area: Area) =>
  linksForArea(area, t, { organizationId: 'org-1', services: [grafana] });

describe('the links of each area', () => {
  it.each<[Area, string[][]]>([
    [
      'app',
      [
        ['Dashboard', '/dashboard'],
        ['Forms', '/ui-components'],
        ['Charts', '/charts'],
      ],
    ],
    [
      'settings',
      [
        ['Profile', '/settings/profile'],
        ['Billing', '/settings/billing'],
        ['Security', '/settings/security'],
      ],
    ],
    [
      'organization',
      [
        ['Org Details', '/organizations/org-1/details'],
        ['Members', '/organizations/org-1/members'],
      ],
    ],
    [
      'admin',
      [
        ['Overview', '/admin/dashboard'],
        ['Users', '/admin/users'],
        ['Organizations', '/admin/organizations'],
        ['Contact', '/admin/contact'],
        ['Newsletter', '/admin/newsletter'],
        ['Notifications', '/admin/notifications'],
        ['AI Visibility', '/admin/crawlers'],
        ['Security Events', '/admin/security-events'],
        ['Jobs', '/admin/jobs'],
        ['Logs', '/admin/logs'],
        ['Grafana', 'https://example.com/admin/grafana'],
        ['Theme', '/admin/theme'],
        ['Settings', '/admin/settings'],
      ],
    ],
  ])('%s', (area, expected) => {
    expect(links(area).map(({ label, to }) => [label, to])).toEqual(expected);
  });

  it('are pages of the app, and only a service is outside it', () => {
    const app = readFileSync(join(import.meta.dirname, '../../../src/client/App.tsx'), 'utf8');
    const pages = [...app.matchAll(/path="([^"]+)"/g)].map(([, path]) => path);
    const all = [backLink(t), ...AREAS.flatMap(links)];
    for (const { to, external } of all) {
      expect(pages.includes(to.replace('org-1', ':orgId')), to).toBe(!external);
    }
    expect(all.filter((link) => link.external).map((link) => link.label)).toEqual(['Grafana']);
  });

  it('say more in the tooltip of an icon where the name is short', () => {
    const longer = links('admin').filter((link) => link.tooltip);
    expect(longer.map(({ label, tooltip }) => [label, tooltip])).toEqual([
      ['Contact', 'Contact Submissions'],
      ['Jobs', 'Background Jobs'],
      ['Grafana', 'Logs and metrics'],
    ]);
  });

  it('are in groups in the admin area: people, messages, the system and how the app is set up', () => {
    const first = links('admin').filter((link) => link.startsGroup);
    expect(first.map((link) => link.label)).toEqual(['Users', 'Contact', 'Security Events', 'Theme']);
  });

  it('are none without an organization to show', () => {
    expect(linksForArea('organization', t)).toEqual([]);
  });
});

describe('the area of a page', () => {
  it.each<[string, Area]>([
    ['/dashboard', 'app'],
    ['/ui-components', 'app'],
    ['/settings/billing', 'settings'],
    ['/organizations/org-1/members', 'organization'],
    ['/admin/users', 'admin'],
    // Only a whole word of the path counts.
    ['/administration', 'app'],
    ['/settings-of-another-page', 'app'],
  ])('%s: %s', (path, area) => {
    expect(areaForPath(path, true)).toBe(area);
  });

  it('is never the admin area for someone who is not a super admin', () => {
    expect(areaForPath('/admin/users', false)).toBe('app');
    expect(areaForPath('/settings/billing', false)).toBe('settings');
  });

  it.each([
    ['/organizations/org-1/members', 'org-1'],
    ['/organizations/org-1', 'org-1'],
    ['/organizations', undefined],
    ['/admin/organizations', undefined],
  ])('%s is about the organization %s', (path, id) => {
    expect(organizationIdInPath(path)).toBe(id);
  });
});

describe('the current link', () => {
  it.each(AREAS)('%s: every link is current on its own page only', (area) => {
    const all = links(area);
    for (const link of all) {
      expect(all.filter((other) => isCurrent(other, link.to))).toEqual([link]);
    }
  });

  it('is none on a page below it or above it', () => {
    const [profile] = links('settings');
    expect(isCurrent(profile, '/settings/profile/photo')).toBe(false);
    expect(isCurrent(profile, '/settings')).toBe(false);
  });
});
