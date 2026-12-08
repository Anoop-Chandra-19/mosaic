import { describe, expect, it } from 'vitest';
import { runTaskWithCleanup } from '../runTaskWithCleanup';

describe('runTaskWithCleanup', () => {
  it('runs the cleanup after the task finishes, without calling onFailure', async () => {
    const calls: string[] = [];
    await runTaskWithCleanup({
      run: async () => {
        calls.push('run');
      },
      onFailure: () => calls.push('failure'),
      onSettled: () => calls.push('settled'),
    });
    expect(calls).toEqual(['run', 'settled']);
  });

  it('passes the error to onFailure, then runs the cleanup', async () => {
    const calls: unknown[] = [];
    const error = new Error('The disk is full');
    await runTaskWithCleanup({
      run: () => Promise.reject(error),
      onFailure: (caught) => calls.push(caught),
      onSettled: () => calls.push('settled'),
    });
    expect(calls).toEqual([error, 'settled']);
  });

  it('rejects with the error onFailure throws, and still runs the cleanup', async () => {
    const calls: string[] = [];
    const error = new Error('The main process refused the write');
    await expect(
      runTaskWithCleanup({
        run: () => Promise.reject(error),
        onFailure: (caught) => {
          throw caught;
        },
        onSettled: () => calls.push('settled'),
      })
    ).rejects.toBe(error);
    expect(calls).toEqual(['settled']);
  });
});
