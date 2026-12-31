import { describe, expect, it } from 'vitest';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { canUseTypedName, listMenuModels, type MenuGroup } from '../listMenuModels';
import type { MenuList, MenuProvider } from '../menuProvider';

const ready = (models: string[], withoutTools: string[] = []): MenuList => ({
  status: 'ready',
  models,
  withoutTools,
});

const keyed = (id: ModelProviderId, list: MenuList, used: string[] = []): MenuProvider => ({
  id,
  keyState: 'saved',
  address: null,
  list,
  used,
});

const OLLAMA_ADDRESS = 'http://127.0.0.1:11434';
const ollama = (list: MenuList, used: string[] = []): MenuProvider => ({
  id: 'ollama',
  keyState: 'local',
  address: OLLAMA_ADDRESS,
  list,
  used,
});

const ANTHROPIC = keyed(
  'anthropic',
  ready(['claude-opus-5', 'claude-sonnet-5', 'claude-haiku-5']),
  ['claude-sonnet-5']
);
const OPENROUTER = keyed(
  'openrouter',
  ready(['openai/gpt-6', 'anthropic/claude-opus-5', 'openai/gpt-5'], ['mistralai/mistral-7b']),
  ['openai/gpt-5']
);

const list = (
  providers: MenuProvider[],
  current: { provider: ModelProviderId; model: string | null },
  { query = '', opened = [] as ModelProviderId[] } = {}
) => listMenuModels({ providers, current, query, opened });

const namesOf = ({ known, rest }: MenuGroup) => ({
  known: known.map((model) => model.name),
  rest: rest.flatMap((section) => section.models.map((model) => model.name)),
});

describe('listMenuModels', () => {
  it('puts the provider in use first, with its used and current models, and counts the rest', () => {
    const groups = list([ANTHROPIC, OPENROUTER], {
      provider: 'openrouter',
      model: 'anthropic/claude-opus-5',
    });
    expect(groups.map((group) => group.provider.id)).toEqual(['openrouter', 'anthropic']);
    expect(namesOf(groups[0])).toEqual({
      known: ['openai/gpt-5', 'anthropic/claude-opus-5'],
      rest: [],
    });
    expect(groups[0].countWhenOpened).toBe(4);
    expect(groups[0].known.map((model) => model.isCurrent)).toEqual([false, true]);
    expect(groups[1].countWhenOpened).toBe(3);
  });

  it('shows the whole list at once when no model of it has been used', () => {
    const [group] = list([keyed('openai', ready(['gpt-6', 'gpt-5']))], {
      provider: 'openai',
      model: null,
    });
    expect(namesOf(group)).toEqual({ known: [], rest: ['gpt-6', 'gpt-5'] });
    expect(group.countWhenOpened).toBeNull();
  });

  it('groups an opened OpenRouter list by vendor, and puts models without tools last', () => {
    const [group] = list(
      [OPENROUTER],
      { provider: 'openrouter', model: 'openai/gpt-5' },
      { opened: ['openrouter'] }
    );
    expect(
      group.rest.map(({ vendor, models }) => [vendor, models.map((model) => model.name)])
    ).toEqual([
      ['openai', ['openai/gpt-6']],
      ['anthropic', ['anthropic/claude-opus-5']],
      [null, ['mistralai/mistral-7b']],
    ]);
    expect(group.rest[2].models[0]).toMatchObject({ canUseTools: false, canPick: false });
  });

  it('shows everything on the user’s own server, and leaves out a used model Ollama deleted', () => {
    const current = { provider: 'ollama', model: 'qwen3:14b' } as const;
    const used = ['deleted:7b', 'qwen3:14b'];
    const [running] = list([ollama(ready(['gemma3:12b', 'qwen3:14b']), used)], current);
    expect(namesOf(running)).toEqual({ known: ['qwen3:14b'], rest: ['gemma3:12b'] });

    // Without a list, Mosaic can't tell which models were deleted.
    const failed: MenuList = { status: 'failed', failure: { reason: 'unreachable' } };
    const [stopped] = list([ollama(failed, used)], current);
    expect(namesOf(stopped).known).toEqual(used);
  });

  it('searches closed lists too, and leaves out providers with no match', () => {
    const current = { provider: 'anthropic', model: 'claude-sonnet-5' } as const;
    const groups = list([ANTHROPIC, OPENROUTER], current, { query: 'OPUS' });
    expect(groups.map((group) => namesOf(group).rest)).toEqual([
      ['claude-opus-5'],
      ['anthropic/claude-opus-5'],
    ]);
    expect(list([ANTHROPIC, OPENROUTER], current, { query: 'gpt' })).toHaveLength(1);
  });

  it('keeps a provider whose list is missing while searching', () => {
    const groups = list(
      [ANTHROPIC, keyed('openai', { status: 'failed', failure: { reason: 'unreachable' } })],
      { provider: 'anthropic', model: null },
      { query: 'grok' }
    );
    expect(groups.map((group) => group.provider.id)).toEqual(['openai']);
    expect(canUseTypedName(groups, 'grok')).toBe(true);
  });

  it('offers the typed name unless a model found has that text in its name', () => {
    const openai = keyed('openai', ready(['gpt-4-1106-preview', 'gpt-6']));
    const canUse = (query: string) =>
      canUseTypedName(list([openai], { provider: 'openai', model: null }, { query }), query);
    expect(canUse('GPT-6')).toBe(false);
    // This finds gpt-4-1106-preview, but the user may want a model that isn't listed.
    expect(canUse('gpt-4.1')).toBe(true);
    expect(canUse('gpt 6')).toBe(false);
    expect(canUse('claude sonnet')).toBe(true);
    expect(canUse('')).toBe(false);
  });

  it('lets no model be picked on a refused key', () => {
    const [group] = list([keyed('openai', { status: 'keyRefused' }, ['gpt-5'])], {
      provider: 'openai',
      model: 'gpt-6',
    });
    expect(group.known).toEqual([
      { name: 'gpt-5', isCurrent: false, canUseTools: true, canPick: false },
      { name: 'gpt-6', isCurrent: true, canUseTools: true, canPick: false },
    ]);
  });

  it('shows a Google model once when its chosen name starts with models/', () => {
    const [group] = list(
      [keyed('google', ready(['gemini-3-pro', 'gemini-3-flash']))],
      { provider: 'google', model: 'models/gemini-3-pro' },
      { opened: ['google'] }
    );
    expect(namesOf(group)).toEqual({ known: ['models/gemini-3-pro'], rest: ['gemini-3-flash'] });
  });
});
