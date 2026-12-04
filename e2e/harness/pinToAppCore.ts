import { execFileSync } from 'node:child_process';

/**
 * The core a hand-run check under load gives the app (`MOSAIC_APP_CORE`, set by
 * `scripts/run-under-load.ts`), or undefined when nothing is pinned. Only the app and its
 * display share that core with the busy loops; the test runner stays on the other cores, so
 * the check's own work doesn't take time from the app it measures.
 */
export function readAppCore(): string | undefined {
  const core = process.env.MOSAIC_APP_CORE;
  if (core === undefined || core === '') return undefined;
  if (!/^\d+$/.test(core))
    throw new Error(`Expected MOSAIC_APP_CORE to be a core number, received "${core}"`);
  return core;
}

/** Lists a process and every process under it, as they are now. */
function listProcessTree(rootPid: number): number[] {
  const children = new Map<number, number[]>();
  const table = execFileSync('ps', ['-e', '-o', 'pid=,ppid='], { encoding: 'utf8' });
  for (const line of table.trim().split('\n')) {
    const [pid, parentPid] = line.trim().split(/\s+/).map(Number);
    children.set(parentPid, [...(children.get(parentPid) ?? []), pid]);
  }
  const tree: number[] = [];
  const pending = [rootPid];
  while (pending.length > 0) {
    const pid = pending.pop()!;
    tree.push(pid);
    pending.push(...(children.get(pid) ?? []));
  }
  return tree;
}

/**
 * Pins a process, its threads and every process under it to `core`. Processes it starts
 * later inherit the core, which covers each page's renderer, started by Chromium's zygote.
 * A process that exits while the tree is pinned is skipped.
 */
export function pinProcessTreeToCore(rootPid: number, core: string): void {
  for (const pid of listProcessTree(rootPid)) {
    try {
      execFileSync('taskset', ['-a', '-p', '-c', core, String(pid)], { stdio: 'ignore' });
    } catch (error) {
      if (isProcessAlive(pid)) {
        throw new Error(`Could not pin process ${pid} to core ${core}`, { cause: error });
      }
    }
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
