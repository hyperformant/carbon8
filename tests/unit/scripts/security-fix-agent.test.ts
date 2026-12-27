/**
 * The one question the version channel asks Claude, on a fake client: what
 * counts as a yes, and that every other outcome leaves the patch waiting.
 * Then how it signs in, on the real client over a fake network: as the job,
 * with no stored key. Nothing here reaches the API.
 */
import Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askSecurityFix, SOURCES } from '../../../scripts/security-fix-agent.mjs';
import { CORE } from '../../../scripts/version-channel.mjs';

const PATCH = { name: 'library/traefik', current: 'v3.8.3', version: 'v3.8.4' };
const SOURCE = 'https://github.com/traefik/traefik/security/advisories/GHSA-xxxx';

type Reply = { stop_reason: string; content: object[]; container?: { id: string } };
const reply = (answer: object, stop_reason = 'end_turn'): Reply => ({
  stop_reason,
  content: [
    { type: 'server_tool_use', id: 't1', name: 'web_search', input: {} },
    { type: 'text', text: 'Searching.' },
    { type: 'text', text: JSON.stringify(answer) },
  ],
});
const yes = (source = SOURCE) => ({ security_fix: true, advisory: 'GHSA-xxxx', source });
/** A client whose calls answer in turn. */
function client(...replies: Array<Reply | Error>) {
  const create = vi.fn(async (_params: Record<string, unknown>) => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { create, claude: { beta: { messages: { create } } } };
}

/** What the workflow gives the plan step, and what the runner adds for `id-token: write`. */
const SIGN_IN = {
  ANTHROPIC_FEDERATION_RULE_ID: 'fdrl_test',
  ANTHROPIC_ORGANIZATION_ID: '00000000-0000-0000-0000-000000000000',
  ANTHROPIC_SERVICE_ACCOUNT_ID: 'svac_test',
  ANTHROPIC_WORKSPACE_ID: 'wrkspc_test',
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://runner.example/token?api-version=2.0',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner-token',
};

beforeEach(() => {
  for (const [name, value] of Object.entries(SIGN_IN)) vi.stubEnv(name, value);
  // A key or another host left in the environment must change nothing.
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-left-over');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', undefined);
  vi.stubEnv('ANTHROPIC_BASE_URL', undefined);
  vi.stubEnv('ANTHROPIC_PROFILE', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const message = (answer: object) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-6',
  content: [{ type: 'text', text: JSON.stringify(answer) }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 1, output_tokens: 1 },
});

/** A network of three hosts: GitHub's token endpoint, Anthropic's sign-in, the API. */
function network({
  github,
  exchange = () => json({ access_token: 'short-lived', token_type: 'Bearer', expires_in: 600 }),
}: {
  github?: () => Response;
  exchange?: () => Response;
} = {}) {
  const calls: Array<{ to: string; url: URL; headers: Headers; body: Record<string, unknown> }> =
    [];
  // A new token each time it is asked, as GitHub gives.
  const token = () =>
    json({ value: `github-jwt-${calls.filter((c) => c.to === 'github').length}` });
  const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const to =
      url.host === 'runner.example'
        ? 'github'
        : url.pathname === '/v1/oauth/token'
          ? 'exchange'
          : 'messages';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    calls.push({ to, url, headers: new Headers(init.headers), body });
    if (to === 'github') return (github ?? token)();
    if (to === 'exchange') return exchange();
    return json(message(yes()));
  });
  vi.stubGlobal('fetch', fetch);
  return { calls, fetch, sent: (to: string) => calls.filter((c) => c.to === to) };
}

describe('askSecurityFix', () => {
  it("a yes with a source on the maker's site is a fix", async () => {
    const { claude, create } = client(reply(yes()));
    expect(await askSecurityFix(PATCH, claude)).toEqual({ fix: true, source: SOURCE });
    const [params] = create.mock.calls[0];
    expect(params.messages).toEqual([
      {
        role: 'user',
        content: expect.stringContaining('Older version: v3.8.3\nNewer version: v3.8.4'),
      },
    ]);
  });

  it.each([
    ['a no', { security_fix: false, advisory: '', source: '' }],
    ['a yes with no source', yes('')],
    ['a yes sourced from another site', yes('https://evil.example/traefik')],
    ['a yes sourced from a lookalike host', yes('https://github.com.evil.example/x')],
    ['a yes over plain http', yes(SOURCE.replace('https:', 'http:'))],
    ['a yes that is not a boolean', { ...yes(), security_fix: 'true' }],
  ])('%s leaves the patch waiting', async (_what, answer) => {
    expect(await askSecurityFix(PATCH, client(reply(answer)).claude)).toEqual({ fix: false });
  });

  it('the model can read and search only the sites that count', async () => {
    const { claude, create } = client(reply(yes()));
    await askSecurityFix(PATCH, claude);
    const { tools } = create.mock.calls[0][0] as { tools: Array<Record<string, unknown>> };
    expect(tools.map((tool) => tool.name)).toEqual(['web_search', 'web_fetch']);
    for (const tool of tools) {
      expect(tool.allowed_domains).toEqual([
        'github.com',
        'traefik.io',
        'nvd.nist.gov',
        'cve.org',
        'osv.dev',
      ]);
      expect(tool.max_uses).toBeLessThanOrEqual(4);
    }
  });

  it('sends a paused turn back unchanged, in the same container, and stops after three', async () => {
    const paused = { ...reply({}, 'pause_turn'), container: { id: 'c1' } };
    const { claude, create } = client(paused, reply(yes()));
    expect((await askSecurityFix(PATCH, claude)).fix).toBe(true);
    const second = create.mock.calls[1][0] as { messages: object[]; container: string };
    expect(second.messages.at(-1)).toEqual({ role: 'assistant', content: paused.content });
    expect(second.container).toBe('c1');

    const stuck = client(paused, paused, paused, paused, paused);
    expect(await askSecurityFix(PATCH, stuck.claude)).toEqual({
      fix: false,
      problem: 'stopped: pause_turn',
    });
    expect(stuck.create).toHaveBeenCalledTimes(4);
  });

  it.each(['refusal', 'max_tokens', 'schema_enforcement_failed'])(
    'a reply that stopped at %s is no answer, whatever it says',
    async (stop) => {
      expect(await askSecurityFix(PATCH, client(reply(yes(), stop)).claude)).toEqual({
        fix: false,
        problem: `stopped: ${stop}`,
      });
    },
  );

  it('an API failure is a problem named by its class and status, never its text', async () => {
    const error = new Anthropic.AuthenticationError(
      401,
      { message: 'secret detail' },
      'secret detail',
      new Headers(),
    );
    expect(await askSecurityFix(PATCH, client(error).claude)).toEqual({
      fix: false,
      problem: 'AuthenticationError 401',
    });
  });

  it('a reply that is not JSON is a problem', async () => {
    const bad = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'yes, definitely' }] };
    expect((await askSecurityFix(PATCH, client(bad).claude)).problem).toBe(
      'the answer was not JSON',
    );
  });

  it('asks nothing about a component with no sources', async () => {
    const { claude, create } = client();
    expect(await askSecurityFix({ ...PATCH, name: 'alpine/socat' }, claude)).toEqual({
      fix: false,
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('signs in as the job: a new GitHub token addressed to Anthropic, traded under the rule', async () => {
    const { sent } = network();
    expect(await askSecurityFix(PATCH)).toEqual({ fix: true, source: SOURCE });

    const [asked] = sent('github');
    expect(asked.url.searchParams.get('audience')).toBe('https://api.anthropic.com');
    expect(asked.url.searchParams.get('api-version')).toBe('2.0');
    expect(asked.headers.get('authorization')).toBe('Bearer runner-token');

    const [traded] = sent('exchange');
    expect(traded.url.origin).toBe('https://api.anthropic.com');
    expect(traded.body).toEqual({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: 'github-jwt-1',
      federation_rule_id: 'fdrl_test',
      organization_id: '00000000-0000-0000-0000-000000000000',
      service_account_id: 'svac_test',
      workspace_id: 'wrkspc_test',
    });

    const [question] = sent('messages');
    expect(question.url.origin + question.url.pathname).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(question.headers.get('authorization')).toBe('Bearer short-lived');
    expect(question.headers.get('x-api-key')).toBeNull();
    expect(question.body.model).toBe('claude-opus-5-6');
  });

  // GitHub's token is good for one sign-in: a second question needs a second one.
  it('asks GitHub again for each question, never the same token twice', async () => {
    const { sent } = network();
    await askSecurityFix(PATCH);
    await askSecurityFix(PATCH);
    expect(sent('exchange').map((c) => c.body.assertion)).toEqual(['github-jwt-1', 'github-jwt-2']);
  });

  it.each([
    ['no rule is named', 'ANTHROPIC_FEDERATION_RULE_ID'],
    ['the job may not ask GitHub who it is (no request URL)', 'ACTIONS_ID_TOKEN_REQUEST_URL'],
    ['the job may not ask GitHub who it is (no request token)', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN'],
  ])('asks nothing, of anyone, when %s', async (_what, name) => {
    // An unset repository variable reaches the step as an empty string.
    vi.stubEnv(name, '');
    const { fetch } = network();
    expect(await askSecurityFix(PATCH)).toEqual({ fix: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each<[string, Parameters<typeof network>[0], string]>([
    [
      'GitHub refuses the token',
      { github: () => json({ message: 'secret detail' }, 403) },
      'GitHub identity token 403',
    ],
    ['GitHub answers with no token', { github: () => json({}) }, 'GitHub identity token 200'],
    [
      'Anthropic refuses the trade',
      { exchange: () => json({ error: { message: 'secret detail' } }, 401) },
      'WorkloadIdentityError 401',
    ],
  ])(
    'a sign-in that fails because %s is a problem by status, and no question is sent',
    async (_what, net, problem) => {
      const { sent } = network(net);
      expect(await askSecurityFix(PATCH)).toEqual({ fix: false, problem });
      expect(sent('messages')).toEqual([]);
    },
  );

  it('has sources for every core component, and for nothing else', () => {
    expect(Object.keys(SOURCES).sort()).toEqual([...CORE].sort());
    expect(SOURCES.k3s.notes('v1.37.5+k3s1')).toBe(
      'https://github.com/k3s-io/k3s/releases/tag/v1.37.5%2Bk3s1',
    );
    expect(SOURCES['autoscaling/cluster-autoscaler'].notes('v1.37.1')).toBe(
      'https://github.com/kubernetes/autoscaler/releases/tag/cluster-autoscaler-1.37.1',
    );
  });
});
