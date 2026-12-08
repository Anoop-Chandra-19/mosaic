/*
 * The React Compiler cannot compile a component or hook whose body contains `try … finally`,
 * a `throw` inside `try`, or a conditional expression (`?.`, `??`, `&&`, `? :`) inside
 * `try`. It skips that component entirely, and the build still succeeds. Components pass
 * their async work to this function instead, so the `try` statement sits outside them.
 */

export interface TaskSteps {
  /** The work itself. It may return early or throw. */
  run: () => Promise<void>;
  /** Runs when `run` throws. If this function throws, the returned promise rejects. */
  onFailure: (error: unknown) => void;
  /** Runs after `run` finishes or fails, even when `onFailure` throws. */
  onSettled?: () => void;
}

/** Runs `try { run } catch { onFailure } finally { onSettled }`. */
export async function runTaskWithCleanup({ run, onFailure, onSettled }: TaskSteps): Promise<void> {
  try {
    await run();
  } catch (error) {
    onFailure(error);
  } finally {
    onSettled?.();
  }
}
