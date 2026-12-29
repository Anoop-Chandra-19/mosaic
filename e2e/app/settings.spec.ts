import { expect, type Page } from '@playwright/test';
import { removeAppProfile, test, withApp } from '../harness/launch';

async function openSettings(page: Page, section: string) {
  await page.getByRole('button', { name: 'Open settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('navigation').getByRole('button', { name: section }).click();
  await expect(dialog.getByRole('heading', { name: section })).toBeVisible();
  return dialog;
}

/**
 * Waits until every setting written before this call is stored. Calls reach main in order,
 * so once this one answers, the earlier writes have finished.
 */
async function waitForSettingWrites(page: Page) {
  await page.evaluate(() => window.mosaic.db.boot());
}

const mosaic = withApp();

test('settings are grouped as the design has them, and take effect', async () => {
  const { page, errors } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();

  const settings = await openSettings(page, 'Document');
  await settings.getByRole('radio', { name: 'US Letter' }).click();
  await settings.getByRole('navigation').getByRole('button', { name: 'Appearance' }).click();
  await settings.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  // AI is off by default. Its controls are shown but disabled until it is turned on.
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  await expect(settings.locator('[inert]')).toHaveCount(1);
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await expect(settings.locator('[inert]')).toHaveCount(0);
  await settings.getByRole('button', { name: 'Provider' }).click();
  await page.getByRole('menuitemradio', { name: /^Ollama/ }).click();
  // A local model needs no key.
  await expect(settings.getByText('API key', { exact: true })).toHaveCount(0);

  const stored = await page.evaluate(async () => {
    const boot = await window.mosaic.db.boot();
    if (!boot.ok) throw new Error(boot.message);
    return {
      ui: JSON.parse(boot.value.settings['renderer.ui']!),
      agentSettings: JSON.parse(boot.value.settings['renderer.agent']!),
    };
  });
  expect(stored.ui.state).toMatchObject({ paperSize: 'letter', theme: 'light' });
  expect(stored.agentSettings.state).toMatchObject({ enabled: true, provider: 'ollama' });
  expect(errors).toEqual([]);
});

test('Ollama’s model is picked from the chat models pulled on this machine', async () => {
  const { app, page, errors } = mosaic();
  // Main asks Ollama through net.fetch. This replaces net.fetch with a fake Ollama that has
  // two chat models and an embedding model, with gemma loaded, so the test never depends on
  // the models this machine has pulled.
  await app.evaluate(({ net }) => {
    net.fetch = async (input, init) => {
      if (String(input).endsWith('/api/tags')) {
        return Response.json({
          models: [
            { name: 'qwen3.5:9b', size: 6_600_000_000 },
            { name: 'nomic-embed-text:latest', size: 274_302_450 },
            { name: 'gemma4:12b', size: 7_600_000_000 },
          ],
        });
      }
      if (String(input).endsWith('/api/ps')) {
        return Response.json({ models: [{ name: 'gemma4:12b', context_length: 8192 }] });
      }
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      return Response.json({
        capabilities: model.startsWith('nomic') ? ['embedding'] : ['completion'],
        model_info: { 'gemma4.context_length': 131_072 },
      });
    };
  });
  await page.getByRole('button', { name: /Blank resume/ }).click();

  const settings = await openSettings(page, 'AI assistant');
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await settings.getByRole('button', { name: 'Provider' }).click();
  await page.getByRole('menuitemradio', { name: /^Ollama/ }).click();

  await settings.getByRole('combobox', { name: 'Ollama model' }).click();
  await expect(page.getByRole('option')).toHaveText(['gemma4:12b7.6 GB', 'qwen3.5:9b6.6 GB']);
  await page.getByRole('option', { name: /gemma4:12b/ }).click();
  // Focus moves to the next field and stays there after the list has finished closing.
  const contextField = settings.getByRole('textbox', {
    name: 'Ollama context window, in tokens',
  });
  await contextField.focus();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(contextField).toBeFocused();
  const stored = await page.evaluate(async () => {
    const boot = await window.mosaic.db.boot();
    if (!boot.ok) throw new Error(boot.message);
    return JSON.parse(boot.value.settings['renderer.agent']!);
  });
  expect(stored.state.modelsByProvider.ollama).toBe('gemma4:12b');

  // Until the user sets the context window, Ollama's own value applies. Settings shows what
  // helps choose one.
  await expect(contextField).toHaveValue('');
  await expect(contextField).toHaveAttribute('placeholder', '8,192 · Ollama’s setting');
  await expect(settings.getByText(/gemma4:12b supports up to 131,072 tokens/)).toBeVisible();
  await contextField.fill('lots');
  await contextField.press('Enter');
  await expect(settings.getByText('That isn’t a number of tokens.')).toBeVisible();
  // A value above what the model supports is allowed. Settings warns about it and keeps it.
  await contextField.fill('200,000');
  await contextField.press('Enter');
  await expect(contextField).toHaveValue('200,000');
  const storedWindow = () =>
    page.evaluate(async () => {
      const boot = await window.mosaic.db.boot();
      if (!boot.ok) throw new Error(boot.message);
      return JSON.parse(boot.value.settings['renderer.agent']!).state.ollamaContextTokens;
    });
  expect(await storedWindow()).toBe(200_000);
  await settings.getByRole('button', { name: 'Use Ollama’s setting' }).click();
  await expect(contextField).toHaveValue('');
  expect(await storedWindow()).toBeNull();

  // When Ollama stops, Refresh reports it, and the chosen model stays.
  await app.evaluate(({ net }) => {
    net.fetch = () => Promise.reject(new TypeError('connect ECONNREFUSED'));
  });
  await settings.getByRole('button', { name: 'Refresh Ollama models' }).click();
  await expect(settings.getByText('Nothing answered at 127.0.0.1:11434.')).toBeVisible();
  await expect(settings.getByRole('combobox', { name: 'Ollama model' })).toHaveText(/gemma4:12b/);
  expect(errors).toEqual([]);
});

test('an OpenAI-compatible server’s address and model reach the run that uses them', async () => {
  const { app, page, errors } = mosaic();
  // This replaces net.fetch with a fake server at the address typed. Main asks it for its
  // model list, then for a reply.
  await app.evaluate(({ net }) => {
    const asked: string[] = [];
    (globalThis as { serverAsked?: string[] }).serverAsked = asked;
    net.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) {
        asked.push(url);
        return Response.json({ data: [{ id: 'local-a' }, { id: 'local-b' }] });
      }
      const body = input instanceof Request ? await input.text() : String(init?.body);
      asked.push(`${url} ${(JSON.parse(body) as { model: string }).model}`);
      return Response.json({ error: { message: 'Stop here' } }, { status: 400 });
    };
  });
  await page.getByRole('button', { name: /Blank resume/ }).click();

  const settings = await openSettings(page, 'AI assistant');
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await settings.getByRole('button', { name: 'Provider' }).click();
  await page.getByRole('menuitemradio', { name: /^OpenAI-compatible/ }).click();

  const address = settings.getByRole('textbox', { name: 'Server address' });
  await address.fill('gpu-box:1234/v1');
  await address.press('Enter');
  await expect(address).toHaveValue('http://gpu-box:1234');
  await expect(settings.getByText(/A server at gpu-box:1234, so your resume text/)).toBeVisible();

  await settings.getByRole('combobox', { name: 'OpenAI-compatible model' }).click();
  await page.getByRole('option', { name: 'local-b' }).click();
  await settings.getByRole('button', { name: 'Close settings' }).click();

  const box = page.getByRole('textbox', { name: 'Message' });
  await box.fill('Tighten my summary.');
  await box.press('Enter');
  await expect(page.getByText('The server refused the request.')).toBeVisible();

  const asked = await app.evaluate(
    () => (globalThis as { serverAsked?: string[] }).serverAsked ?? []
  );
  expect(asked).toContain('http://gpu-box:1234/v1/models');
  expect(asked).toContain('http://gpu-box:1234/v1/chat/completions local-b');
  expect(errors).toEqual([]);
});

test('Ollama can live elsewhere on the network, and Settings says where text goes', async () => {
  const { app, page } = mosaic();
  // This records every address main asks, and answers as an Ollama with no models pulled.
  await app.evaluate(({ net }) => {
    const asked: string[] = [];
    (globalThis as { ollamaAsked?: string[] }).ollamaAsked = asked;
    net.fetch = async (input) => {
      asked.push(String(input));
      return Response.json({ models: [] });
    };
  });
  const asked = () =>
    app.evaluate(() => (globalThis as { ollamaAsked?: string[] }).ollamaAsked ?? []);
  await page.getByRole('button', { name: /Blank resume/ }).click();

  const settings = await openSettings(page, 'AI assistant');
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await settings.getByRole('button', { name: 'Provider' }).click();
  await page.getByRole('menuitemradio', { name: /^Ollama/ }).click();
  await expect(settings.getByText('your resume text never leaves it')).toBeVisible();
  await expect.poll(asked).toContain('http://127.0.0.1:11434/api/tags');

  // For a machine on the network typed without a scheme, Settings adds `http://` and keeps
  // the port.
  const field = settings.getByRole('textbox', { name: 'Ollama address' });
  await field.fill('gpu-box:8080');
  await field.press('Enter');
  await expect(field).toHaveValue('http://gpu-box:8080');
  await expect.poll(asked).toContain('http://gpu-box:8080/api/tags');
  await expect(
    settings.getByText(/Ollama at gpu-box:8080, so your resume text goes there/)
  ).toBeVisible();
  await expect(
    settings.getByText(/Ollama runs on your own hardware, here on your network/)
  ).toBeVisible();

  // Settings says when the text is not an address, and sends nothing to it.
  const before = (await asked()).length;
  await field.fill('ftp://gpu-box');
  await field.press('Enter');
  await expect(settings.getByText('That isn’t an address.')).toBeVisible();
  expect(await asked()).toHaveLength(before);

  await settings.getByRole('button', { name: 'Use this computer' }).click();
  await expect(field).toHaveValue('http://127.0.0.1:11434');
  const stored = await page.evaluate(async () => {
    const boot = await window.mosaic.db.boot();
    if (!boot.ok) throw new Error(boot.message);
    return JSON.parse(boot.value.settings['renderer.agent']!);
  });
  expect(stored.state.ollamaAddress).toBe('http://127.0.0.1:11434');
});

test('Ctrl+, opens Settings', async () => {
  const { page } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();

  await page.keyboard.press('Control+,');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('heading', { name: 'General' })).toBeVisible();
});

test('Import & export opens the import dialog', async () => {
  const { page } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();

  const settings = await openSettings(page, 'Import & export');
  await settings.getByRole('button', { name: 'Import…' }).click();

  await expect(page.getByRole('dialog', { name: 'Import' })).toBeVisible();
});

test('erasing local data starts Mosaic over, settings included', async () => {
  const { page } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  await page.keyboard.press('Control+Shift+L');
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  const settings = await openSettings(page, 'Privacy');
  await settings.getByRole('button', { name: 'Erase local data' }).click();
  await page
    .getByRole('dialog', { name: 'Erase local data' })
    .getByRole('button', { name: 'Erase everything' })
    .click();

  // The app reloads over an empty database, showing the Start panel in the default theme.
  await expect(page.getByRole('button', { name: /Blank resume/ })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const boot = await page.evaluate(async () => {
    const result = await window.mosaic.db.boot();
    if (!result.ok) throw new Error(result.message);
    return result.value;
  });
  expect(boot.templates).toEqual([]);
  expect(boot.settings['renderer.ui']).toBeUndefined();
});

test('settings survive quitting and relaunching', async ({ launchApp }) => {
  const first = await launchApp();
  const { userDataDir } = first;
  try {
    const html = first.page.locator('html');
    await expect(html).toHaveClass(/dark/);
    await first.page.keyboard.press('Control+Shift+L');
    await expect(html).not.toHaveClass(/dark/);

    // Calls reach main in order, so once this one answers, the theme write has finished.
    const { settings } = await first.page.evaluate(async () => {
      const boot = await window.mosaic.db.boot();
      if (!boot.ok) throw new Error(boot.message);
      return boot.value;
    });
    expect(JSON.parse(settings['renderer.ui']!)).toMatchObject({ state: { theme: 'light' } });
    await first.app.close();

    const second = await launchApp(userDataDir);
    try {
      await expect(second.page.locator('html')).not.toHaveClass(/dark/);
      expect(second.errors).toEqual([]);
    } finally {
      await second.app.close();
    }
  } finally {
    removeAppProfile(userDataDir);
  }
});

test('the System theme follows the operating system, and changes when it does', async () => {
  const { page, errors } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  const html = page.locator('html');
  await page.emulateMedia({ colorScheme: 'light' });

  const settings = await openSettings(page, 'Appearance');
  await settings.getByRole('radio', { name: 'System' }).click();
  await expect(html).not.toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveClass(/dark/);

  // The theme shortcut picks Light or Dark directly, so the theme stops following the system.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+L');
  await expect(html).not.toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).not.toHaveClass(/dark/);
  expect(errors).toEqual([]);
});

test('without the live preview, the editor takes the whole width', async () => {
  const { page, errors } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  const sidebar = page.getByRole('complementary');

  const settings = await openSettings(page, 'Appearance');
  await settings.getByRole('switch', { name: 'Show live preview' }).click();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('main')).toHaveCount(0);
  const windowWidth = await page.evaluate(() => innerWidth);
  expect((await sidebar.boundingBox())!.width).toBeGreaterThan(windowWidth * 0.9);
  // Nothing else is left to show, so the sidebar cannot be hidden.
  await expect(page.getByRole('button', { name: 'Toggle sidebar' })).toHaveCount(0);
  await page.keyboard.press('Control+b');
  await expect(sidebar).toBeVisible();
  expect(errors).toEqual([]);
});

test('Settings lists every keyboard shortcut, in its own section', async () => {
  const { page, errors } = mosaic();
  const settings = await openSettings(page, 'Keyboard shortcuts');

  const documentGroup = settings.getByRole('region', { name: 'Document' });
  await expect(documentGroup.getByText('Name version')).toBeVisible();
  const platform = await page.evaluate(() => window.mosaic.platform);
  const platformNames: Record<string, string> = {
    darwin: 'macOS',
    win32: 'Windows',
    linux: 'Linux',
  };
  await expect(
    settings.getByText(
      `Keys are shown for ${platformNames[platform] ?? platform}, the system Mosaic is running on.`
    )
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('compact density tightens the sidebar, and only the sidebar', async () => {
  const { page, errors } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  const section = page.getByRole('complementary').getByText('Experience', { exact: true });
  const comfortable = (await section.locator('..').boundingBox())!.height;

  const settings = await openSettings(page, 'Appearance');
  await settings.getByRole('radio', { name: 'Compact' }).click();
  await expect(page.locator('html')).toHaveClass(/dense/);
  await page.keyboard.press('Escape');
  expect((await section.locator('..').boundingBox())!.height).toBeLessThan(comfortable);
  expect(errors).toEqual([]);
});

test('a launch opens what Settings says: the Start panel, or the template picker', async ({
  launchApp,
}) => {
  const first = await launchApp();
  const { userDataDir } = first;
  try {
    await first.page.getByRole('button', { name: /Blank resume/ }).click();
    const settings = await openSettings(first.page, 'General');
    await settings.getByRole('combobox', { name: 'Open on launch' }).click();
    await first.page.getByRole('option', { name: 'Start a new resume' }).click();
    await waitForSettingWrites(first.page);
    await first.app.close();

    // The Start panel opens over the template that was open, and the user can close it.
    const second = await launchApp(userDataDir);
    await expect(second.page.getByRole('heading', { name: 'Start a new resume' })).toBeVisible();
    // On Linux the window's own Close button is also on the page, so look inside the panel.
    await second.page
      .getByRole('region', { name: 'Start a new resume' })
      .getByRole('button', { name: 'Close', exact: true })
      .click();
    await expect(second.page.getByText('Untitled resume').first()).toBeVisible();
    const again = await openSettings(second.page, 'General');
    await again.getByRole('combobox', { name: 'Open on launch' }).click();
    await second.page.getByRole('option', { name: 'Template picker' }).click();
    await waitForSettingWrites(second.page);
    await second.app.close();

    const third = await launchApp(userDataDir);
    try {
      await expect(third.page.getByRole('heading', { name: /Start/ })).toHaveCount(0);
      await expect(third.page.getByRole('tab', { name: 'Templates' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(third.errors).toEqual([]);
    } finally {
      await third.app.close();
    }
  } finally {
    removeAppProfile(userDataDir);
  }
});
