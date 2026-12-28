import { describe, expect, it } from 'vitest';
import { findQueryInName, isModelListed } from '../matchModelNames';

describe('isModelListed', () => {
  it('finds Gemini’s model by either of its names', () => {
    expect(isModelListed(['gemini-3.8-flash'], 'models/gemini-3.8-flash')).toBe(true);
    expect(isModelListed(['gemini-3.8-flash'], 'gemini-3.8-flash')).toBe(true);
    expect(isModelListed(['gemini-3.8-flash'], 'gemini-3.8-pro')).toBe(false);
  });
});

describe('findQueryInName', () => {
  it('splits the name around the first match, keeping the name’s case', () => {
    expect(findQueryInName('anthropic/claude-Sonnet-5', 'sonnet')).toEqual({
      before: 'anthropic/claude-',
      match: 'Sonnet',
      after: '-5',
    });
    expect(findQueryInName('gpt-5', 'claude')).toBeNull();
    expect(findQueryInName('gpt-5', '  ')).toBeNull();
  });
});
