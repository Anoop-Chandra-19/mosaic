import { expect } from '@playwright/test';
import { runDevTool } from '../harness/devTools';
import { removeAppProfile, test } from '../harness/launch';

test('suggestions and their card in the conversation survive quitting and relaunching', async ({
  launchApp,
}) => {
  const first = await launchApp();
  const { userDataDir } = first;
  try {
    await runDevTool(first.page, 'exampleResume');
    await runDevTool(first.page, 'scriptedModel', { isOn: true });
    await runDevTool(first.page, 'askAgentNew', { text: 'Tighten my bullets.' });
    await first.page.getByRole('button', { name: '2 suggestions waiting' }).click();

    // The review opens on the first suggestion. It is applied, and the other is left waiting.
    const review = first.page.getByRole('region', { name: 'Suggestion review' });
    const inspector = review.getByRole('complementary', { name: 'Suggestions' });
    await inspector.getByRole('button', { name: 'Keep', exact: true }).click();
    await review.getByRole('button', { name: 'Apply 1 suggestion' }).click();
    await expect(
      inspector.getByRole('heading', { name: 'Applied 1 of 2 suggestions' })
    ).toBeVisible();
    await first.app.close();

    const second = await launchApp(userDataDir);
    try {
      const { page } = second;
      await expect(page.getByRole('button', { name: '1 suggestion waiting' })).toBeVisible();
      const conversation = page
        .getByRole('complementary', { name: 'Assistant' })
        .getByRole('region', { name: 'Conversation' });
      await expect(conversation.getByText('Applied 1 of 2 suggestions')).toBeVisible();
      await expect(conversation.getByText('1 suggestion ready to review')).toBeVisible();

      await conversation.getByRole('button', { name: 'Open on the page' }).click();
      await expect(page.getByRole('heading', { name: 'Reviewing 1 suggestion' })).toBeVisible();
      expect(second.errors).toEqual([]);
    } finally {
      await second.app.close();
    }
  } finally {
    removeAppProfile(userDataDir);
  }
});
