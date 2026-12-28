import type { Locator, Page } from '@playwright/test';

/**
 * Chooses the OpenAI-compatible provider and a model name in Settings › AI assistant. The name
 * is typed, so it works with a fake server that lists no models. `settings` is the open dialog.
 */
export async function chooseServerModel(page: Page, settings: Locator, model = 'local-model') {
  await settings.getByRole('button', { name: 'Provider' }).click();
  await page.getByRole('menuitemradio', { name: /^OpenAI-compatible/ }).click();
  await settings.getByRole('combobox', { name: 'OpenAI-compatible model' }).fill(model);
  await page.getByRole('option', { name: `Use “${model}”` }).click();
}
