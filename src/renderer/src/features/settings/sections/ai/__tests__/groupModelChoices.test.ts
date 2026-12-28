import { describe, expect, it } from 'vitest';
import { groupModelChoices } from '../groupModelChoices';

describe('groupModelChoices', () => {
  it('lists the models used before, then the rest of the key’s list, each once', () => {
    const groups = groupModelChoices({
      provider: 'anthropic',
      used: ['claude-opus-5'],
      listed: ['claude-sonnet-5', 'claude-opus-5', 'claude-haiku-5'],
      query: '',
    });
    expect(groups).toEqual([
      { heading: 'Used before', models: ['claude-opus-5'] },
      { heading: 'From your key', models: ['claude-sonnet-5', 'claude-haiku-5'] },
    ]);
  });

  it('includes models used before even when the key doesn’t list them', () => {
    const groups = groupModelChoices({
      provider: 'openai',
      used: ['gpt-old'],
      listed: [],
      query: '',
    });
    expect(groups).toEqual([{ heading: 'Used before', models: ['gpt-old'] }]);
  });

  it('groups OpenRouter’s list by vendor, in the list’s order, with counts', () => {
    const groups = groupModelChoices({
      provider: 'openrouter',
      used: [],
      listed: ['openai/gpt-5.6-terra', 'qwen/qwen-4-max', 'openai/o5', 'anthropic/claude-sonnet-5'],
      query: '',
    });
    expect(groups.map((group) => [group.heading, group.count])).toEqual([
      ['openai', 2],
      ['qwen', 1],
      ['anthropic', 1],
    ]);
  });

  it('includes only the models that match the query, ignoring case', () => {
    const groups = groupModelChoices({
      provider: 'openrouter',
      used: ['anthropic/claude-opus-5', 'openai/gpt-5.6-terra'],
      listed: ['anthropic/claude-sonnet-5', 'openai/o5', 'google/gemini-3.8-pro'],
      query: ' CLAUDE ',
    });
    expect(groups).toEqual([
      { heading: 'Used before', models: ['anthropic/claude-opus-5'] },
      { heading: 'anthropic', count: 1, models: ['anthropic/claude-sonnet-5'] },
    ]);
  });
});
