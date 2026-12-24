import type { ProposalFlag } from '@/types/agentProposal';
import { readNumbers } from './readNumbers';

/** The ways the model could calculate a new number from two numbers already in the text. */
const DERIVATIONS: ((a: number, b: number) => number)[] = [
  (a, b) => a + b,
  (a, b) => a - b,
  (a, b) => a * b,
  (a, b) => a / b,
  (a, b) => ((a - b) / a) * 100,
  (a, b) => (b / a) * 100,
];

/**
 * Check whether a number could be calculated from two of the known numbers. For example, a
 * drop from 18% to 3% is a reduction of 83%. The match allows for rounding.
 */
function isCalculated(value: number, known: number[]): boolean {
  return known.some((a, i) =>
    known.some(
      (b, j) =>
        i !== j &&
        DERIVATIONS.some((derive) => {
          const result = derive(a, b);
          return Number.isFinite(result) && Math.abs(result - value) < 0.5;
        })
    )
  );
}

/**
 * Flag numbers in `after` that are in neither `before` nor `requestText`. A number the model
 * could have calculated from the numbers in `before` gets a different flag from one that
 * has no source.
 */
export function checkNewNumbers(
  before: string,
  after: string,
  requestText: string
): ProposalFlag[] {
  const known = new Set([...readNumbers(before), ...readNumbers(requestText)]);
  const added = [...readNumbers(after)].filter((number) => !known.has(number));
  const knownValues = [...readNumbers(before)].map(Number);
  const calculated = added.filter((number) => isCalculated(Number(number), knownValues));
  const unsourced = added.filter((number) => !calculated.includes(number));
  return [
    ...(unsourced.length ? [{ kind: 'newNumbers' as const, words: unsourced }] : []),
    ...(calculated.length ? [{ kind: 'calculatedNumbers' as const, words: calculated }] : []),
  ];
}
