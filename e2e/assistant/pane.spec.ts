import { expect, type Page } from '@playwright/test';
import { chooseServerModel } from '../harness/chooseServerModel';
import { runDevTool } from '../harness/devTools';
import { test, withApp } from '../harness/launch';

const mosaic = withApp();

/** AI is turned on and off in one place only: Settings. */
async function setAiEnabled(page: Page, on: boolean) {
  await page.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  const toggle = settings.getByRole('switch', { name: 'Enable AI assistant' });
  if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
  await settings.getByRole('button', { name: 'Close settings' }).click();
}

test('the assistant pane appears on the right only while AI is on', async () => {
  const { page, errors } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  const pane = page.getByRole('complementary', { name: 'Assistant' });

  // AI is off by default, and then nothing in the window points at it.
  await expect(pane).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'AI Tools' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Toggle assistant' })).toHaveCount(0);
  await expect(page.getByText(/\bAI\b/)).toHaveCount(0);

  await setAiEnabled(page, true);
  await expect(pane).toBeVisible();
  await expect(pane.getByText(/Ask for a change in your own words/)).toBeVisible();
  const model = pane.getByRole('button', { name: /^Model:/ });
  await expect(model).toHaveText('OpenAI·Choose a model');

  // It sits right of the preview.
  const previewBox = await page.getByRole('main').boundingBox();
  const paneBox = await pane.boundingBox();
  expect(paneBox!.x).toBeGreaterThanOrEqual(previewBox!.x + previewBox!.width - 1);

  // Closed and reopened: the ✕, the shortcut, and the status bar's toggle.
  await pane.getByRole('button', { name: 'Close assistant' }).click();
  await expect(pane).toHaveCount(0);
  await page.keyboard.press('Control+Backslash');
  await expect(pane).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Toggle assistant' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(pane).toHaveCount(0);
  await toggle.click();
  await expect(pane).toBeVisible();

  // A model is chosen from the prompt box, without losing the unsent text.
  const box = pane.getByRole('textbox', { name: 'Message' });
  await box.fill('Tighten my bullets.');
  await expect(pane.getByRole('button', { name: 'Send' })).toBeDisabled();
  await model.click();
  await page.getByRole('combobox', { name: 'Search models' }).fill('gpt-made-up');
  await page.keyboard.press('Enter');
  await expect(model).toHaveText('OpenAI·gpt-made-up');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('Tighten my bullets.');
  await expect(pane.getByRole('button', { name: 'Send' })).toBeEnabled();

  // The menu's last button opens the AI settings. Turning AI off there closes the pane.
  await model.click();
  await page.getByRole('button', { name: /^Set up/ }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await expect(pane).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Toggle assistant' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('asking in the prompt box shows the ask and the reply, and the box is ready again', async () => {
  const { page, errors } = mosaic();
  await runDevTool(page, 'exampleResume');
  await runDevTool(page, 'scriptedModel', { isOn: true });
  await setAiEnabled(page, true);
  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const box = pane.getByRole('textbox', { name: 'Message' });

  await box.fill('Tighten my bullets.');
  await box.press('Enter');

  const conversation = pane.getByRole('region', { name: 'Conversation' });
  await expect(conversation.getByText('Tighten my bullets.')).toBeVisible();
  await expect(conversation.getByText('Done. They’re waiting for your review.')).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(pane.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(page.getByRole('button', { name: '2 suggestions waiting' })).toBeVisible();

  // One step is that step by name; two fold into a line that opens on what they did, named from
  // what each call was about. The run's total comes once, at the end.
  await expect(conversation.getByText('Read your resume')).toBeVisible();
  const runLine = conversation.getByRole('button', { name: /^2 steps/ });
  await expect(runLine).toHaveAttribute('aria-expanded', 'false');
  await runLine.click();
  await expect(conversation.getByText('Rewrote a bullet')).toBeVisible();
  await expect(conversation.getByText(/^3 steps/)).toBeVisible();
  await expect(conversation.getByText('Harbor Freight Labs · 1st bullet')).toBeVisible();

  // The Trace holds the record of the same run, its result read as the row opens. Esc comes back.
  await pane.getByRole('tab', { name: /^Trace/ }).click();
  const trace = pane.getByRole('region', { name: 'Trace' });
  await expect(conversation).toBeHidden();
  await trace.getByRole('button', { name: /^Read your resume/ }).click();
  await expect(trace.getByText('Arguments')).toBeVisible();
  await expect(trace.getByText('Result', { exact: true })).toBeVisible();
  await expect(trace.getByText('Loading the result')).toHaveCount(0);
  await expect(trace.locator('pre').last()).not.toBeEmpty();

  // An edit saved after the read puts it out of date, as main says; the filter leaves that step.
  await page.getByRole('complementary').first().getByText('Organized the team book club').click();
  await page.keyboard.type(' monthly');
  await page.keyboard.press('Enter');
  await expect(trace.getByText('Out of date: you edited after this read')).toBeVisible();
  await pane.getByRole('button', { name: 'Only flagged' }).click();
  await expect(trace.getByRole('button', { name: /^Read your resume/ })).toBeVisible();
  await expect(trace.getByText('Wrote', { exact: true })).toHaveCount(0);

  await trace.getByRole('button', { name: /^Read your resume/ }).press('Escape');
  await expect(conversation).toBeVisible();
  await expect(trace).toHaveCount(0);

  // The filter outlives the tab. A step links to its record, even one the filter would hide, and
  // coming back lands on that step, marked and with the keyboard on it.
  const step = conversation.getByRole('button', { name: /^Rewrote a bullet/ });
  await step.click();
  await expect(pane.getByRole('button', { name: 'Only flagged' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(trace.getByText('Arguments')).toBeVisible();
  await expect(trace.getByRole('button', { name: /^Rewrote a bullet/ })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(conversation).toBeVisible();
  await expect(step).toBeFocused();
  await expect(step).toBeInViewport();

  // The total links to its run, with no record open.
  await conversation.getByRole('button', { name: 'Trace', exact: true }).click();
  await expect(trace.getByRole('button', { name: /^Run 1/ })).toBeFocused();
  await expect(trace.getByText('Arguments')).toHaveCount(0);
  await pane.getByRole('button', { name: 'Only flagged' }).click();
  await page.keyboard.press('Escape');
  await expect(conversation).toBeVisible();

  await pane.getByRole('button', { name: 'New conversation' }).click();
  await expect(conversation.getByText('Tighten my bullets.')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the list of conversations opens from Sessions, goes back with Esc, and opens another', async () => {
  const { page, errors } = mosaic();
  await runDevTool(page, 'exampleResume');
  await runDevTool(page, 'manyConversations', { count: 60 });
  await runDevTool(page, 'longConversation', { messages: 8 });
  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const box = pane.getByRole('textbox', { name: 'Message' });
  await box.fill('Words I haven’t sent.');

  const opener = pane.getByRole('button', { name: 'Sessions' });
  await opener.click();
  const list = pane.getByRole('region', { name: 'Conversations' });
  const rows = list.getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  // The box and the tabs are out of reach while it covers them.
  await expect(box.locator('xpath=ancestor::*[@inert]')).toHaveCount(1);

  // Only the first page, until scrolling asks for the next.
  await expect(rows).toHaveCount(50);
  await rows.last().scrollIntoViewIfNeeded();
  await list.getByRole('list').evaluate((scroller) => (scroller.scrollTop = scroller.scrollHeight));
  await expect(rows).toHaveCount(61);
  await expect(list.getByText('That’s every conversation.')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(box).toHaveValue('Words I haven’t sent.');

  // The conversation it was opened from is the current one, where the keyboard lands.
  await opener.click();
  const current = list.locator('[aria-current="true"]');
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(current).not.toBeFocused();
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(box).toHaveValue('Words I haven’t sent.');
  expect(errors).toEqual([]);
});

test('a conversation is deleted from its row after asking, the open one and a running one too', async () => {
  const { app, page, errors } = mosaic();
  // A server that holds every request, so a run stays going until it is stopped.
  await app.evaluate(({ net }) => {
    net.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) return Response.json({ data: [] });
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        )
      );
    };
  });
  await runDevTool(page, 'exampleResume');
  await runDevTool(page, 'manyConversations', { count: 2 });
  await page.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  await chooseServerModel(page, settings);
  await settings.getByRole('button', { name: 'Close settings' }).click();
  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const box = pane.getByRole('textbox', { name: 'Message' });
  await pane.getByRole('button', { name: 'New conversation', exact: true }).click();
  await box.fill('Tailor this to the Striped posting.');
  await box.press('Enter');
  await expect(pane.getByRole('button', { name: 'Stop' })).toBeVisible();

  const opener = pane.getByRole('button', { name: 'Sessions' });
  await opener.click();
  const list = pane.getByRole('region', { name: 'Conversations' });
  const rows = list.getByRole('listitem');
  await expect(rows).toHaveCount(3);

  // Keep it has the keyboard, and Esc means Keep it without leaving the list.
  await rows
    .nth(1)
    .getByRole('button', { name: /What stands out/ })
    .focus();
  await page.keyboard.press('Delete');
  const question = list.getByRole('alertdialog');
  await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(list).toBeVisible();
  await expect(rows.nth(1).getByRole('button', { name: /What stands out/ })).toBeFocused();

  // From the menu, an ordinary one.
  await rows
    .nth(1)
    .getByRole('button', { name: /What stands out/ })
    .press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Stop the run' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByText(/^Deleted “What stands out/)).toBeVisible();
  // The keyboard stays where it was working: on the row above.
  await expect(rows.first().getByRole('button', { name: /Tailor this/ })).toBeFocused();

  // The running one is open: its run stops, it goes, and the pane moves to a new conversation.
  await rows
    .first()
    .getByRole('button', { name: /Tailor this/ })
    .press('Delete');
  await expect(question).toContainText('It’s running now.');
  await expect(question).toContainText('the pane moves to a new conversation');
  await question.getByRole('button', { name: 'Stop and delete' }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('New conversation');
  await expect(page.getByText(/^Stopped and deleted “Tailor this/)).toBeVisible();
  await expect(rows.first().locator('[aria-current="true"]')).toHaveCount(1);

  // Nothing is going any more, and neither is back when the list is read again.
  await page.keyboard.press('Escape');
  await expect(pane.getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await opener.click();
  await expect(rows).toHaveCount(2);
  await expect(list.getByText(/Tailor this/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a run going elsewhere shows under the header, turns down a send, and is one click away', async () => {
  const { app, page, errors } = mosaic();
  // A server that holds every request, so a run stays going until it is stopped.
  await app.evaluate(({ net }) => {
    net.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) return Response.json({ data: [] });
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        )
      );
    };
  });
  await runDevTool(page, 'exampleResume');
  await page.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await chooseServerModel(page, settings);
  await settings.getByRole('button', { name: 'Close settings' }).click();
  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const box = pane.getByRole('textbox', { name: 'Message' });
  const stop = pane.getByRole('button', { name: 'Stop' });
  const send = pane.getByRole('button', { name: 'Send', exact: true });
  const goToIt = pane.getByRole('button', { name: 'Go to it' });

  // A first message: its run is here from the start, so the strip never shows for it.
  await box.fill('Tailor this to the Striped posting.');
  await box.press('Enter');
  await expect(stop).toBeVisible();
  await expect(goToIt).toHaveCount(0);

  // Somewhere else, the box can't stop that run, and Esc leaves it alone.
  await pane.getByRole('button', { name: 'New conversation', exact: true }).click();
  await expect(pane.getByText('Tailor this to the Striped posting.')).toBeVisible();
  await expect(goToIt).toBeVisible();
  await expect(stop).toHaveCount(0);
  await box.fill('Shorten my summary.');
  await page.keyboard.press('Escape');
  await expect(goToIt).toBeVisible();

  // Main turns the send down; the strip says why, and the words stay.
  await box.press('Enter');
  await expect(pane.getByRole('alert')).toContainText('One run at a time.');
  await expect(box).toHaveValue('Shorten my summary.');
  await expect(send).toBeEnabled();

  // There, it's the box's to stop again, and the strip is gone.
  await goToIt.click();
  await expect(stop).toBeVisible();
  await expect(goToIt).toHaveCount(0);
  await expect(pane.getByRole('alert')).toHaveCount(0);
  await expect(box).toHaveValue('Shorten my summary.');
  await stop.click();
  await expect(send).toBeVisible();
  expect(errors).toEqual([]);
});

test('a long conversation opens on its newest, reads back to its first holding your place, and a send comes back', async () => {
  const { page, errors } = mosaic();
  await runDevTool(page, 'exampleResume');
  await runDevTool(page, 'longConversation', { messages: 800 });
  const conversation = page.getByRole('region', { name: 'Conversation' });
  await expect(conversation.getByText('What stands out in part 200?')).toHaveCount(1);
  await expect
    .poll(() =>
      conversation.evaluate(
        ({ scrollHeight, scrollTop, clientHeight }) => scrollHeight - scrollTop - clientHeight
      )
    )
    .toBeLessThan(2);
  await expect(conversation.getByText('What stands out in part 1?')).toHaveCount(0);

  // At the very top, the place held is what was first on screen, not what landed above it.
  const firstRead = conversation.getByText('What stands out in part', { exact: false }).first();
  const firstReadText = await firstRead.innerText();
  await conversation.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect.poll(() => conversation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(
    conversation.getByText('What stands out in part', { exact: false }).first()
  ).not.toHaveText(firstReadText);
  await expect(conversation.getByText(firstReadText)).toBeInViewport();

  await expect(async () => {
    await conversation.evaluate((element) => element.scrollTo({ top: 0 }));
    await expect(conversation.getByText('What stands out in part 1?')).toBeInViewport({
      timeout: 200,
    });
  }).toPass();
  // Far from the newest, which has gone until it is wanted again.
  await expect(conversation.getByText('What stands out in part 200?')).toHaveCount(0);

  await runDevTool(page, 'scriptedModel', { isOn: true });
  const box = page
    .getByRole('complementary', { name: 'Assistant' })
    .getByRole('textbox', { name: 'Message' });
  await box.fill('Tighten my bullets.');
  await box.press('Enter');
  await expect(conversation.getByText('Done. They’re waiting for your review.')).toBeInViewport();
  await expect(conversation.getByText('What stands out in part 200?')).toHaveCount(1);
  await expect(conversation.getByText('What stands out in part 1?')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('far back in a long conversation, a run that stops still says so, and a button goes back', async () => {
  const { app, page, errors } = mosaic();
  // A server that holds the request until told, then refuses it.
  await app.evaluate(({ net }) => {
    const held = globalThis as unknown as { refuseRequest?: () => void };
    net.fetch = async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) return Response.json({ data: [{ id: 'listed-model' }] });
      await new Promise<void>((resolve) => (held.refuseRequest = resolve));
      return Response.json({ error: { message: 'Not today.' } }, { status: 400 });
    };
  });
  await runDevTool(page, 'exampleResume');
  await runDevTool(page, 'longConversation', { messages: 800 });
  await page.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  await chooseServerModel(page, settings);
  await settings.getByRole('button', { name: 'Close settings' }).click();

  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const conversation = pane.getByRole('region', { name: 'Conversation' });
  await expect(conversation.getByText('What stands out in part 200?')).toHaveCount(1);
  await expect(pane.getByRole('button', { name: /^Go to the newest/ })).toHaveCount(0);

  // The conversation keeps the model it last used until another one is picked in it.
  const model = pane.getByRole('button', { name: /^Model:/ });
  await expect(model).toContainText('Anthropic');
  await model.click();
  await page.getByRole('option', { name: /listed-model/ }).click();
  await expect(model).toContainText('listed-model');

  const box = pane.getByRole('textbox', { name: 'Message' });
  await box.fill('Tighten my summary.');
  await box.press('Enter');
  await expect(pane.getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(conversation.getByText('Tighten my summary.')).toBeVisible();

  await expect(async () => {
    await conversation.evaluate((element) => element.scrollTo({ top: 0 }));
    await expect(conversation.getByText('What stands out in part 200?')).toHaveCount(0, {
      timeout: 200,
    });
  }).toPass();
  await expect(pane.getByRole('button', { name: 'Go to the newest. Working' })).toBeVisible();

  await app.evaluate(() =>
    (globalThis as unknown as { refuseRequest: () => void }).refuseRequest()
  );
  const notice = pane.getByRole('status', { name: /^Run stopped/ });
  await expect(notice).toContainText('The server refused the request.');
  await expect(conversation.getByText('Tighten my summary.')).toHaveCount(0);

  const newest = pane.getByRole('button', { name: 'Go to the newest. New' });
  await newest.click();
  await expect(conversation.getByText('Tighten my summary.')).toBeInViewport();
  await expect(newest).toHaveCount(0);
  await expect(notice).toContainText('The server refused the request.');
  expect(errors).toEqual([]);
});

test('a very long error leaves the prompt box and its way forward in reach, even in a short window', async () => {
  const { app, page, errors } = mosaic();
  // Stand in for a server that refuses with far more words than fit.
  await app.evaluate(({ net }) => {
    net.fetch = async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) return Response.json({ data: [] });
      const message = 'The server has a great deal to say about this.\n'.repeat(200);
      return Response.json({ error: { message } }, { status: 400 });
    };
  });
  await runDevTool(page, 'exampleResume');
  await page.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation')
    .getByRole('button', { name: /AI assistant/ })
    .click();
  await settings.getByRole('switch', { name: 'Enable AI assistant' }).click();
  await chooseServerModel(page, settings);
  await settings.getByRole('button', { name: 'Close settings' }).click();

  const pane = page.getByRole('complementary', { name: 'Assistant' });
  const box = pane.getByRole('textbox', { name: 'Message' });
  await box.fill('Tighten my summary.');
  await box.press('Enter');
  const notice = pane.getByRole('status', { name: /^Run stopped/ });
  await expect(notice).toContainText('The server refused the request.');

  const paneBottom = async () => {
    const paneBox = await pane.boundingBox();
    return paneBox!.y + paneBox!.height;
  };
  const expectInPane = async (control: ReturnType<typeof pane.getByRole>) => {
    await control.scrollIntoViewIfNeeded();
    const controlBox = await control.boundingBox();
    expect(controlBox!.y + controlBox!.height).toBeLessThanOrEqual(await paneBottom());
  };
  const send = pane.getByRole('button', { name: 'Send', exact: true });
  const sendAgain = pane.getByRole('button', { name: 'Send again' });
  const quoted = notice.getByText(/great deal to say/);

  // The message scrolls by itself, so the notice stays a size that fits beside the rest.
  expect(await quoted.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true
  );
  await expectInPane(send);
  await expectInPane(sendAgain);

  // The smallest window: the notice gives way, never the box or the conversation's floor.
  await page.setViewportSize({ width: 800, height: 540 });
  await expectInPane(send);
  await expectInPane(sendAgain);
  await expect(box).toBeInViewport({ ratio: 1 });
  const conversation = await pane.getByRole('region', { name: 'Conversation' }).boundingBox();
  expect(conversation!.height).toBeGreaterThanOrEqual(120);
  expect(errors).toEqual([]);
});

test('on a narrow window the assistant lies over the preview instead of squeezing it', async () => {
  const { page } = mosaic();
  await page.getByRole('button', { name: /Blank resume/ }).click();
  await setAiEnabled(page, true);
  const pane = page.getByRole('complementary', { name: 'Assistant' });

  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(pane).toHaveCSS('position', 'relative');

  await page.setViewportSize({ width: 800, height: 700 });
  await expect(pane).toHaveCSS('position', 'absolute');
  // The preview keeps the room the sidebar leaves it.
  const previewBox = await page.getByRole('main').boundingBox();
  expect(previewBox!.width).toBeGreaterThan(400);
});
