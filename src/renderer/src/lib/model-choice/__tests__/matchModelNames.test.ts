import { describe, expect, it } from 'vitest';
import { isModelListed, matchesQuery, splitNameAtMatches } from '../matchModelNames';

describe('matchesQuery', () => {
  it.each([
    ['claude sonnet', 'claude-sonnet-5'],
    ['sonnet claude', 'claude-sonnet-5'],
    ['claude sonnet-5', 'claude-sonnet-5'],
    ['gpt6', 'gpt-6'],
    ['GPT 5.6', 'openai/gpt-5-6'],
    ['qwen3 14b', 'qwen3:14b'],
    ['anthropic opus', 'anthropic/claude-opus-5'],
    ['  ', 'gpt-6'],
  ])('finds with "%s" the model %s', (query, model) =>
    expect(matchesQuery(model, query)).toBe(true)
  );

  it('needs every word, with its letters together', () => {
    expect(matchesQuery('claude-sonnet-5', 'claude opus')).toBe(false);
    expect(matchesQuery('claude-sonnet-5', 'cs5')).toBe(false);
  });
});

describe('isModelListed', () => {
  it('finds Gemini’s model by either of its names', () => {
    expect(isModelListed(['gemini-3.8-flash'], 'models/gemini-3.8-flash')).toBe(true);
    expect(isModelListed(['gemini-3.8-flash'], 'gemini-3.8-flash')).toBe(true);
    expect(isModelListed(['gemini-3.8-flash'], 'gemini-3.8-pro')).toBe(false);
  });
});

describe('splitNameAtMatches', () => {
  /** Writes the matching parts in square brackets. */
  const mark = (name: string, query: string) =>
    splitNameAtMatches(name, query)
      .map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))
      .join('');

  it('marks each word where it first appears, keeping the name’s case', () => {
    expect(mark('anthropic/claude-Sonnet-5', 'sonnet')).toBe('anthropic/claude-[Sonnet]-5');
    expect(mark('claude-sonnet-5', 'sonnet claude')).toBe('[claude]-[sonnet]-5');
    expect(mark('gpt-6-mini', 'gpt6')).toBe('[gpt-6]-mini');
  });

  it('marks nothing without a match or a search', () => {
    expect(mark('gpt-5', 'claude')).toBe('gpt-5');
    expect(mark('gpt-5', '  ')).toBe('gpt-5');
  });
});
