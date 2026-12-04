/**
 * Runs a hand-run check (its Playwright config, the first argument) as is or on a loaded
 * CPU: `--load N` pins the app to one core and runs N busy loops beside it, so every app
 * process gets about 1/(N+1) of that core. The test runner runs on the other cores, and the
 * harness pins the app and its display to the loaded core when it starts them
 * (`MOSAIC_APP_CORE`), so the check's own work never takes the app's time. Linux only,
 * through `taskset`, and it needs at least two cores. Chromium's own
 * CPU throttling slows only the page's main thread, leaving the GPU and compositor at full
 * speed, so it isn't used. `--profile` asks a check that can for CPU profiles too (it sets
 * `MOSAIC_CHECK_PROFILE`).
 *
 *   node scripts/run-under-load.ts scripts/speed-check/playwright.config.ts --load 6
 */
import { spawn, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  options: {
    load: { type: 'string', default: '0' },
    profile: { type: 'boolean', default: false },
  },
  allowPositionals: true,
});
const [config] = positionals;
if (!config) throw new Error('Name the check’s Playwright config first.');
const load = Number(values.load);
if (!Number.isInteger(load) || load < 0) throw new Error('--load takes a whole number.');
if (load > 0 && process.platform !== 'linux') throw new Error('--load needs Linux (taskset).');

const root = path.resolve(import.meta.dirname, '..');
const playwright = [
  path.join(root, 'node_modules/.bin/playwright'),
  'test',
  '-c',
  path.resolve(config),
];
/** The core the app and the busy loops share. The test runner gets every other core. */
const APP_CORE = '0';
const coreCount = os.availableParallelism();
if (load > 0 && coreCount < 2) {
  throw new Error(
    `--load needs at least 2 cores, one for the app and one for the test runner; found ${coreCount}.`
  );
}
const RUNNER_CORES = `1-${coreCount - 1}`;
const pinned = (command: string[]) =>
  load > 0 ? ['taskset', '-c', RUNNER_CORES, ...command] : command;

// Each loop also stops once this script is gone, however it ended.
const BUSY_LOOP =
  'const parent = process.ppid; for (let i = 0; ; i++) if (i % 1e8 === 0 && process.ppid !== parent) process.exit();';

const loops: ChildProcess[] = [];
const stopLoops = () => loops.forEach((loop) => loop.kill());

for (let i = 0; i < load; i++) {
  loops.push(spawn('taskset', ['-c', APP_CORE, process.execPath, '-e', BUSY_LOOP]));
}
console.log(
  load > 0 ? `One core shared with ${load} busy loop${load === 1 ? '' : 's'}.` : 'No added load.'
);
const [command, ...args] = pinned(playwright);
const check = spawn(command, args, {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    ...(values.profile && { MOSAIC_CHECK_PROFILE: '1' }),
    ...(load > 0 && { MOSAIC_APP_CORE: APP_CORE }),
  },
});
check.on('exit', (code) => {
  stopLoops();
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    check.kill(signal);
    stopLoops();
  });
}
