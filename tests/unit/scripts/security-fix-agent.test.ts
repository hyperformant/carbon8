/**
 * The one question the version channel asks Claude, on a fake client: what
 * counts as a yes, and that every other outcome leaves the patch waiting.
 * Nothing here reaches the API.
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

beforeEach(() => vi.stubEnv('ANTHROPIC_API_KEY', 'test-key'));
afterEach(() => vi.unstubAllEnvs());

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

  it('asks nothing without a key, or about a component with no sources', async () => {
    const { claude, create } = client();
    expect(await askSecurityFix({ ...PATCH, name: 'alpine/socat' }, claude)).toEqual({
      fix: false,
    });
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await askSecurityFix(PATCH, claude)).toEqual({ fix: false });
    expect(create).not.toHaveBeenCalled();
  });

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
