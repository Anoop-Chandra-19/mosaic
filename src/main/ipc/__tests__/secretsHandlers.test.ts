import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Database } from '../../db/connection';
import type { KeyTest } from '../../model-providers/model-lists/testApiKey';
import { createApiKeys } from '../../secrets/apiKeys';
import { fakeKeyring, memoryStorage } from '../../secrets/__tests__/fakeKeyring';
import { createSecretsHandlers, type SecretsHandlers } from '../secretsHandlers';

const SECRET = 'sk-ant-secret-value';
const MODEL = 'claude-sonnet-5';
const CHECK = { check: true, forgetOnClose: false };
const DAY = 24 * 60 * 60 * 1000;

let os: ReturnType<typeof fakeKeyring>;
let tested: { provider: string; key: string }[];
let answer: KeyTest;
/** Runs while the provider is being asked, before it answers. */
let duringRequest: () => Promise<unknown>;
let clock: number;
let db: Database;
let keyIndex: ReturnType<typeof memoryStorage>;
let handlers: SecretsHandlers;

/** Creates the handlers as a launch does. The keychain and the database carry over. */
const launch = () =>
  createSecretsHandlers(
    createApiKeys(os.keyring, keyIndex, () => clock),
    async (provider, key) => {
      tested.push({ provider, key });
      await duringRequest();
      return answer;
    },
    () => db,
    () => clock
  );

beforeEach(() => {
  os = fakeKeyring();
  tested = [];
  answer = { ok: true, models: [MODEL, 'claude-opus-5'], withoutTools: [], hiddenCount: 0 };
  duringRequest = async () => {};
  clock = 1_000;
  db = openDatabase(':memory:');
  keyIndex = memoryStorage();
  handlers = launch();
});

afterEach(() => db.close());

/** The providers that have a model list stored. */
const listStoredProviders = () =>
  db
    .prepare<[], string>(
      `select replace(key, 'app.modelLists.', '') from settings
       where key like 'app.modelLists.%' order by key`
    )
    .pluck()
    .all();

describe('secrets handlers', () => {
  it('check every argument, and never quote a refused key', async () => {
    const refusals: [keyof SecretsHandlers, ...unknown[]][] = [
      ['save', 'ollama', SECRET, CHECK],
      ['save', 'acme', SECRET, CHECK],
      ['save', 'anthropic', '', CHECK],
      ['save', 'anthropic', '   ', CHECK],
      ['save', 'anthropic', `${SECRET} extra`, CHECK],
      ['save', 'anthropic', `${SECRET}\n`.repeat(2), CHECK],
      ['save', 'anthropic', 'k'.repeat(4097), CHECK],
      ['save', 'anthropic', 42, CHECK],
      ['save', 'anthropic', SECRET, null],
      ['save', 'anthropic', SECRET, { ...CHECK, check: 'yes' }],
      ['check', 'acme'],
      ['listModels', 'ollama', false],
      ['listModels', 'anthropic', 'yes'],
      ['readSavedModels', 'ollama'],
      ['remove', 'ollama'],
    ];
    for (const [method, ...args] of refusals) {
      const call = async () => (handlers[method] as (...a: unknown[]) => unknown)(...args);
      const error = await call().then(
        () => undefined,
        (e: unknown) => e as Error
      );
      expect(error, `${method}(${JSON.stringify(args).slice(0, 60)})`).toBeInstanceOf(Error);
      expect(error?.message).not.toContain(SECRET);
    }
    expect(os.entries.size).toBe(0);
  });

  it('check a key with the provider before keeping it, trimmed of what a paste brings', async () => {
    expect(await handlers.save('anthropic', `  ${SECRET}\n`, CHECK)).toEqual({
      ok: true,
      status: {
        keychain: 'available',
        saved: { anthropic: { where: 'keychain', savedAt: 1_000, checkedAt: 1_000 } },
      },
    });
    expect(tested).toEqual([{ provider: 'anthropic', key: SECRET }]);
    expect(os.entries.get('anthropic')).toBe(SECRET);
  });

  it('keep nothing new when the check fails, and leave a saved key in place', async () => {
    await handlers.save('anthropic', 'sk-ant-working', CHECK);
    answer = { ok: false, reason: 'refused', httpStatus: 401 };

    expect(await handlers.save('anthropic', SECRET, CHECK)).toEqual(answer);
    expect(os.entries.get('anthropic')).toBe('sk-ant-working');
  });

  it('save without checking only when asked', async () => {
    const saved = await handlers.save('openai', 'sk-offline', { ...CHECK, check: false });

    expect(saved).toMatchObject({ ok: true });
    expect(tested).toEqual([]);
    expect(await handlers.status()).toMatchObject({ saved: { openai: { checkedAt: null } } });
  });

  it('check a saved key again, and note when it passes', async () => {
    await handlers.save('openai', 'sk-saved', { ...CHECK, check: false });

    answer = { ok: false, reason: 'unreachable' };
    expect(await handlers.check('openai')).toEqual(answer);
    expect(await handlers.status()).toMatchObject({ saved: { openai: { checkedAt: null } } });

    answer = { ok: true, models: ['gpt-6-luna'], withoutTools: [], hiddenCount: 4 };
    expect(await handlers.check('openai')).toMatchObject({
      ok: true,
      status: { saved: { openai: { checkedAt: 1_000 } } },
    });
    expect(tested.at(-1)).toEqual({ provider: 'openai', key: 'sk-saved' });
  });

  it('answer a check with no key to check, or one the keychain keeps to itself', async () => {
    expect(await handlers.check('google')).toEqual({
      ok: false,
      reason: 'no-key',
    });

    await handlers.save('anthropic', SECRET, CHECK);
    tested = [];
    os.refusing.add('get');
    expect(await handlers.check('anthropic')).toEqual({ ok: false, reason: 'keychain' });
    expect(tested).toEqual([]);
  });
});

describe('model lists', () => {
  it('are read from the database after a restart, without the keychain or the provider', async () => {
    const listed = { models: [MODEL], withoutTools: ['claude-story'], hiddenCount: 1 };
    answer = { ok: true, ...listed };
    await handlers.save('anthropic', SECRET, CHECK);
    tested = [];
    os.calls.length = 0;
    clock = 9_000;
    handlers = launch();

    expect(await handlers.listModels('anthropic', false)).toEqual({
      ok: true,
      list: { ...listed, listedAt: 1_000 },
      isOutdated: false,
    });
    expect(tested).toEqual([]);
    expect(os.calls).toEqual([]);
  });

  it('can be read without contacting the provider, even when none is saved', async () => {
    await handlers.save('anthropic', SECRET, { ...CHECK, check: false });
    os.calls.length = 0;
    expect(await handlers.readSavedModels('anthropic')).toBeNull();
    expect(await handlers.readSavedModels('openai')).toBeNull();
    expect(tested).toEqual([]);
    expect(os.calls).toEqual([]);

    await handlers.check('anthropic');
    clock += DAY;
    expect(await handlers.readSavedModels('anthropic')).toMatchObject({
      ok: true,
      list: { models: [MODEL, 'claude-opus-5'] },
      isOutdated: true,
    });
    expect(tested).toHaveLength(1);
  });

  it('are outdated after a day, or if the clock was set back', async () => {
    await handlers.save('anthropic', SECRET, CHECK);
    const isOutdatedAt = async (time: number) => {
      clock = time;
      const listing = await handlers.listModels('anthropic', false);
      return listing.ok && listing.isOutdated;
    };

    expect(await isOutdatedAt(1_000 + DAY - 1)).toBe(false);
    expect(await isOutdatedAt(1_000 + DAY)).toBe(true);
    expect(await isOutdatedAt(999)).toBe(true);
  });

  it('stay saved when a refresh fails', async () => {
    await handlers.save('anthropic', SECRET, CHECK);
    answer = { ok: false, reason: 'unreachable' };
    const savedList = {
      models: [MODEL, 'claude-opus-5'],
      withoutTools: [],
      hiddenCount: 0,
      listedAt: 1_000,
    };

    expect(await handlers.listModels('anthropic', true)).toEqual({ ...answer, savedList });
    expect(await handlers.listModels('anthropic', false)).toMatchObject({
      ok: true,
      list: savedList,
    });
  });

  it('are deleted when their key is removed, replaced or forgotten', async () => {
    await handlers.save('anthropic', SECRET, CHECK);
    await handlers.save('openai', 'sk-openai', CHECK);
    await handlers.save('google', 'sk-google', CHECK);

    await handlers.remove('anthropic');
    expect(listStoredProviders()).toEqual(['google', 'openai']);

    clock = 2_000;
    await handlers.save('openai', 'sk-newer', { ...CHECK, check: false });
    expect(listStoredProviders()).toEqual(['google']);

    await handlers.forgetAll();
    expect(listStoredProviders()).toEqual([]);
  });

  it('are not saved if their key is removed during the request', async () => {
    await handlers.save('anthropic', SECRET, CHECK);
    duringRequest = () => handlers.remove('anthropic');

    expect(await handlers.listModels('anthropic', true)).toMatchObject({ ok: true });
    expect(listStoredProviders()).toEqual([]);
  });

  it('ask the provider again on refresh, or once a new key is saved', async () => {
    await handlers.save('anthropic', SECRET, CHECK);
    clock = 2_000;
    answer = { ok: true, models: ['claude-haiku-5'], withoutTools: [], hiddenCount: 0 };
    expect(await handlers.listModels('anthropic', true)).toMatchObject({
      list: { models: ['claude-haiku-5'], listedAt: 2_000 },
    });

    await handlers.save('anthropic', 'sk-ant-newer', { ...CHECK, check: false });
    clock = 3_000;
    expect(await handlers.listModels('anthropic', false)).toMatchObject({
      list: { listedAt: 3_000 },
    });
    expect(tested.at(-1)).toEqual({ provider: 'anthropic', key: 'sk-ant-newer' });
  });

  it('say why there is no list', async () => {
    const noKey = { ok: false, reason: 'no-key', savedList: null };
    expect(await handlers.listModels('openai', false)).toEqual(noKey);

    await handlers.save('anthropic', SECRET, CHECK);
    await handlers.remove('anthropic');
    expect(await handlers.listModels('anthropic', false)).toEqual(noKey);

    await handlers.save('openai', 'sk-saved', { ...CHECK, check: false });
    answer = { ok: false, reason: 'failed', httpStatus: 503 };
    expect(await handlers.listModels('openai', false)).toEqual({ ...answer, savedList: null });
  });
});
