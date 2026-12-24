import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Component test census. A client component or hook with logic (it queries,
 * mutates, fetches, calls the auth client, reads useAuth, submits a form, or
 * uses a hook under hooks/ that does) needs a component test: some file under
 * tests/component/ must import it without vi.mock-ing it away. The shadcn
 * primitives in components/ui/ are out of scope.
 *
 * UNTESTED is a ratchet: it lists the logic files that predate the census.
 * Nothing new joins it; an entry leaves when its test lands or its file goes.
 */

const ROOT = join(__dirname, '..', '..');
const CLIENT = join(ROOT, 'src', 'client');
const COMPONENT_TESTS = join(ROOT, 'tests', 'component');
const SCANNED = ['components', 'hooks', 'pages'];

const PREDATES = 'predates the census (2026-12-23)';

/** Logic files with no component test yet, relative to src/client. */
const UNTESTED: Record<string, string> = {
  'components/AppSidebar.tsx': PREDATES,
  'components/Carbon8Footer.tsx': PREDATES,
  'components/GitHubStarsButton.tsx': PREDATES,
  'components/ImpersonationBanner.tsx': PREDATES,
  'components/NewsletterSignup.tsx': PREDATES,
  'components/NotificationDrawer.tsx': PREDATES,
  'components/PendingInvitations.tsx': PREDATES,
  'components/admin/DockerLogs.tsx': PREDATES,
  'components/auth/TwoFactorCodeForm.tsx': PREDATES,
  'components/sections/faq.tsx': PREDATES,
  'hooks/api/useAdminStats.ts': PREDATES,
  'hooks/api/useHostMaintenance.ts': PREDATES,
  'hooks/api/useInvitations.ts': PREDATES,
  'hooks/api/useSetupStatus.ts': PREDATES,
  'pages/AuthCallback.tsx': PREDATES,
  'pages/admin/Dashboard.tsx': PREDATES,
  'pages/admin/Infrastructure.tsx': PREDATES,
  'pages/admin/Logs.tsx': PREDATES,
  'pages/admin/Organizations.tsx': PREDATES,
  'pages/admin/Settings.tsx': PREDATES,
  'pages/admin/Theme.tsx': PREDATES,
};

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

const rel = (abs: string) => relative(CLIENT, abs).split('\\').join('/');

/** Strip comments so prose that names `useQuery` is not counted as use. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\w])\/\/.*$/gm, '$1');
}

/** The src/client file `spec` names when imported from `fromAbs`, or null. */
function resolveSpec(fromAbs: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(CLIENT, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(fromAbs), spec);
  else return null;
  base = base.replace(/\.(?:[cm]?js|tsx?)$/, '');
  for (const candidate of [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && candidate.startsWith(CLIENT)) return candidate;
  }
  return null;
}

interface Import {
  spec: string;
  /** Named bindings, or null for a default, namespace, side-effect or dynamic import. */
  names: string[] | null;
}

function importsOf(code: string): Import[] {
  const out: Import[] = [];
  for (const m of code.matchAll(/\bimport\s+([^;'"`]*?)\s*from\s*(['"])([^'"]+)\2/g)) {
    const named = /^(?:type\s+)?\{([^}]*)\}$/.exec(m[1].trim());
    const names = named
      ? named[1]
          .split(',')
          .map((p) =>
            p
              .trim()
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0]
          )
          .filter(Boolean)
      : null;
    out.push({ spec: m[3], names });
  }
  for (const m of code.matchAll(/\bimport\s*(['"])([^'"]+)\1|\bimport\(\s*(['"`])([^'"`]+)\3/g)) {
    out.push({ spec: m[2] ?? m[4], names: null });
  }
  return out;
}

/**
 * Files an import really reaches. A barrel (`export { a } from './a'`) maps
 * each named binding to the module that defines it, so importing one hook
 * from hooks/api does not count every hook in it as tested.
 */
function targetsOf(fromAbs: string, imp: Import): string[] {
  const target = resolveSpec(fromAbs, imp.spec);
  if (!target) return [];
  if (!/\/index\.tsx?$/.test(target)) return [target];
  const barrel = stripComments(readFileSync(target, 'utf8'));
  const out: string[] = [];
  for (const m of barrel.matchAll(/\bexport\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2/g)) {
    const exported = m[1].split(',').map((p) =>
      p
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()
    );
    if (imp.names === null || imp.names.some((n) => exported.includes(n))) {
      const source = resolveSpec(target, m[3]);
      if (source) out.push(source);
    }
  }
  return out.length > 0 ? out : [target];
}

const DIRECT_LOGIC: [string, RegExp][] = [
  ['TanStack query or mutation', /\buse(?:Suspense)?(?:Query|Mutation|InfiniteQuery)\s*[(<]/],
  ['fetch', /(?<![\w.])fetch\s*\(/],
  ['the api helpers', /\bapi(?:Json|Fetch)\s*[(<]/],
  ['the auth client', /\bauthClient\s*\./],
  ['useAuth', /\buseAuth\s*\(/],
  ['a form submit handler', /\bonSubmit=\{/],
];

/** Which direct logic signals `code` (comments stripped) shows. */
function directLogic(code: string): string[] {
  return DIRECT_LOGIC.filter(([, re]) => re.test(code)).map(([why]) => why);
}

const sources = SCANNED.flatMap((dir) => walk(join(CLIENT, dir)))
  .filter((abs) => !rel(abs).startsWith('components/ui/'))
  .map((abs) => {
    const code = stripComments(readFileSync(abs, 'utf8'));
    const deps = importsOf(code).flatMap((imp) => targetsOf(abs, imp));
    return { abs, rel: rel(abs), deps, direct: directLogic(code) };
  });

/** Logic files: a direct signal, or a hook under hooks/ that is itself logic. */
function logicFiles(): Set<string> {
  const logic = new Set(sources.filter((s) => s.direct.length > 0).map((s) => s.abs));
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of sources) {
      if (logic.has(s.abs)) continue;
      if (s.deps.some((d) => logic.has(d) && rel(d).startsWith('hooks/'))) {
        logic.add(s.abs);
        grew = true;
      }
    }
  }
  return logic;
}

/** src/client files some component test imports (and does not vi.mock away). */
function testedFiles(): Set<string> {
  const tested = new Set<string>();
  for (const abs of walk(COMPONENT_TESTS)) {
    const code = stripComments(readFileSync(abs, 'utf8'));
    const mocked = new Set(
      [...code.matchAll(/\bvi\.(?:mock|doMock)\(\s*(['"`])([^'"`]+)\1/g)]
        .map((m) => resolveSpec(abs, m[2]))
        .filter((p): p is string => p !== null)
    );
    for (const imp of importsOf(code)) {
      for (const target of targetsOf(abs, imp)) {
        if (!mocked.has(target)) tested.add(target);
      }
    }
  }
  return tested;
}

const logic = logicFiles();
const tested = testedFiles();

describe('component test census: logic components have a component test', () => {
  it('every logic component or hook has a test (or predates the census)', () => {
    const missing = [...logic]
      .filter((abs) => !tested.has(abs) && !(rel(abs) in UNTESTED))
      .map(rel)
      .sort();
    expect(
      missing,
      'These components or hooks have logic but no component test. Add one under ' +
        'tests/component/ that imports the file and drives it the way a user would ' +
        '(see carbon/AGENTS.md, Testing). UNTESTED is for files older than the census, ' +
        'so new ones do not go there.'
    ).toEqual([]);
  });

  it('no UNTESTED entry has a test now', () => {
    const covered = Object.keys(UNTESTED)
      .filter((r) => tested.has(join(CLIENT, r)))
      .sort();
    expect(
      covered,
      'Nice, these have tests now. Delete their lines from UNTESTED in ' +
        'tests/structural/component-test-census.test.ts so they stay covered.'
    ).toEqual([]);
  });

  it('every UNTESTED entry still exists and still has logic', () => {
    const stale = Object.keys(UNTESTED)
      .filter((r) => !logic.has(join(CLIENT, r)))
      .sort();
    expect(
      stale,
      'These UNTESTED entries were moved, deleted or no longer have logic. Delete their ' +
        'lines from UNTESTED in tests/structural/component-test-census.test.ts (if a file ' +
        'moved, its new path needs a test, not a new entry).'
    ).toEqual([]);
  });

  describe('self-check: the census sees what it claims to', () => {
    it.each([
      ['useQuery', "const q = useQuery({ queryKey: ['x'] });"],
      ['useMutation with a type argument', 'const m = useMutation<void, Error>({});'],
      ['useInfiniteQuery', 'useInfiniteQuery(opts);'],
      ['fetch', "await fetch('/api/v1/x');"],
      ['apiJson', "await apiJson<Foo>('/x');"],
      ['the auth client', 'await authClient.signIn.email(body);'],
      ['useAuth', 'const { user } = useAuth();'],
      ['a form submit handler', '<form onSubmit={handleSubmit}>'],
    ])('flags %s', (_name, code) => {
      expect(directLogic(code).length).toBeGreaterThan(0);
    });

    it('does not flag comments, prefetch or a mocked import', () => {
      expect(directLogic(stripComments('// useQuery and fetch(x)\n/* useAuth() */'))).toEqual([]);
      expect(directLogic('queryClient.prefetchQuery(opts);')).toEqual([]);
    });

    it('maps a barrel import to the hook it names, not every hook in the barrel', () => {
      const from = join(COMPONENT_TESTS, 'x.test.tsx');
      const hits = targetsOf(from, { spec: '@/hooks/api', names: ['useInvitations'] }).map(rel);
      expect(hits).toEqual(['hooks/api/useInvitations.ts']);
    });

    it('counts a component that uses a logic hook as logic', () => {
      expect(logic.has(join(CLIENT, 'components/PendingInvitations.tsx'))).toBe(true);
    });

    it('sees the real tree', () => {
      expect(logic.size).toBeGreaterThan(20);
      expect(tested.has(join(CLIENT, 'pages/Login.tsx'))).toBe(true);
      expect([...logic].some((abs) => rel(abs).startsWith('components/ui/'))).toBe(false);
    });
  });
});
