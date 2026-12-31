import { isModelListed } from '@/lib/model-choice/matchModelNames';
import type { MenuProvider } from './menuProvider';

/** The reasons the chosen model can't run. They are found without sending any requests. */
export type ModelProblem = 'cantUseTools' | 'noKey' | 'keyRefused' | 'notAnswering';

export const MODEL_PROBLEM_WORDS: Record<ModelProblem, string> = {
  cantUseTools: 'can’t use tools',
  noKey: 'no key',
  keyRefused: 'key refused',
  notAnswering: 'not answering',
};

export function findModelProblem(
  { keyState, address, list }: Pick<MenuProvider, 'keyState' | 'address' | 'list'>,
  model: string
): ModelProblem | null {
  if (keyState === 'none') return 'noKey';
  if (list.status === 'keyRefused') return 'keyRefused';
  if (list.status === 'ready' && isModelListed(list.withoutTools, model)) return 'cantUseTools';
  const isServerDown =
    address !== null && list.status === 'failed' && list.failure.reason === 'unreachable';
  return isServerDown ? 'notAnswering' : null;
}
