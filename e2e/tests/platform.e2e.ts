/**
 * The signed-in owner's whole path on the live platform, in order on one worker: the Free plan
 * allows one app, so every test after onboarding works on the app it created. Each test finds that
 * app from the run's slug (`services.platform.slug('app')`), so no state lives in this module.
 */
import { FAKE_KEY, api, keyHeader, report } from '../support/api.ts';
import { HAS_MODEL, STRIPE_SKIP } from '../support/env.ts';
import { describe, expect, test } from '../support/test.ts';

const APP = 'app';

describe('onboarding', { session: 'owner', tags: ['onboarding'] }, () => {
  test('creates the first app with the wizard, prefilled from the App Store', { timeout: 90_000 }, async ({ app, browser, screen, services }) => {
    const slug = await services.platform.slug(APP);
    const name = `E2E ${await services.platform.runId}`;
    await app.open('/new');
    await expect(screen.getByRole('heading', 'Add your first app')).toBeVisible();

    await screen.getByRole('textbox', /^App name, store link or bundle id/).fill('Suitcase');
    await screen.getByRole('button', 'Search stores').tap();
    const matches = screen.getByRole('list', 'Matches');
    await expect(matches).toBeVisible({ timeout: 20_000 });
    await matches.getByRole('button').first().tap();

    await expect(screen.getByRole('heading', 'Check the details')).toBeVisible();
    // The store listing filled the name and, from it, the slug.
    const nameBox = screen.getByLabel('Name');
    expect((await nameBox.inputValue()).length).toBeGreaterThan(0);
    expect(await screen.getByLabel('Slug (app id)').inputValue()).toMatch(/^[a-z0-9][a-z0-9-]+$/);
    await nameBox.fill(name);
    await screen.getByLabel('Slug (app id)').fill(slug);
    await expect(screen.getByText('✓ Available. It cannot change later.')).toBeVisible();
    await screen.getByRole('button', 'Continue').tap();

    await expect(screen.getByRole('heading', 'Starting settings')).toBeVisible();
    await screen.getByRole('button', `Create ${name}`).tap();

    await expect(screen.getByRole('heading', 'Connect your app')).toBeVisible({ timeout: 20_000 });
    const project = await services.platform.project(slug);
    expect(project.publicKey).toMatch(/^ipk_[0-9a-f]{36}$/);
    // No mail from this run's reports and replies.
    await services.platform.quietNotifications(slug);
    // The done step stays up with the key and the SDK snippets (it must not turn into the
    // "Free plan includes 1 app" notice now that the account owns its one app).
    await expect(screen.getByText(project.publicKey).first()).toBeVisible();
    await expect(screen.getByRole('tab', 'React Native')).toBeVisible();

    await screen.getByRole('link', `Go to ${name}`).tap();
    await expect(browser).toHaveURL(new RegExp(`/p/${slug}$`));
    await expect(screen.getByRole('heading', 'Versions')).toBeVisible();
  });

  test('a second app is refused on Free', async ({ app, screen, services }) => {
    await app.open('/new');
    await expect(screen.getByText('The Free plan includes 1 app. Upgrade to Pro to add more.')).toBeVisible();
    await expect(screen.getByRole('link', 'See plans')).toBeVisible();
    await expect(screen.getByRole('button', 'Search stores')).toHaveCount(0);
    expect(await services.platform.projectCount()).toBe(1);
  });

  test('signed in, the home page stays the landing page and Go to dashboard opens the project', async ({ app, browser, screen, services }) => {
    await app.open('/');
    await expect(screen.getByRole('heading', 'Old app versions break things. Decide which ones may run.')).toBeVisible();
    await expect(screen.getByRole('link', 'Sign in')).toHaveCount(0);
    await screen.getByRole('link', 'Go to dashboard').first().click();
    await expect(browser).toHaveURL(new RegExp(`/p/${await services.platform.slug(APP)}$`));
  });

  test('an unknown report id shows "Report not found"', async ({ app, screen, services }) => {
    await app.open(`/p/${await services.platform.slug(APP)}/feedback/e2e-no-such-report`);
    await expect(screen.getByRole('heading', 'Report not found')).toBeVisible();
    await expect(screen.getByRole('link', 'All feedback')).toBeVisible();
  });
});

describe('manifest', { session: 'owner', tags: ['manifest'] }, () => {
  test('edit in the JSON editor, publish, see it in history and from the public API', async ({ app, browser, request, screen, services }) => {
    const slug = await services.platform.slug(APP);
    const { publicKey } = await services.platform.project(slug);
    await app.open(`/p/${slug}/rules`);
    await expect(screen.getByRole('heading', 'Update rules')).toBeVisible();
    await expect(screen.getByText('Live: revision 1')).toBeVisible();

    await screen.getByRole('button', 'JSON').tap();
    const editor = screen.getByRole('textbox', 'Manifest JSON');
    await expect(editor).toBeVisible();

    // The editor is resizable: drag its corner down and it grows.
    const before = await editor.boundingBox();
    expect(before).not.toBeNull();
    await editor.scrollIntoView();
    const box = (await editor.boundingBox())!;
    await browser.mouse.move(box.x + box.width - 3, box.y + box.height - 3);
    await browser.mouse.down();
    await browser.mouse.move(box.x + box.width - 3, box.y + box.height + 200);
    await browser.mouse.up();
    const after = (await editor.boundingBox())!;
    expect(after.height).toBeGreaterThan(box.height + 150);

    const live = JSON.parse(await editor.inputValue()) as Record<string, unknown>;
    expect(live.schemaVersion).toBe(1);
    expect(live.app).toBe(slug);
    const notice = { id: `e2e-${await services.platform.runId}`, style: 'banner', dismissible: true, text: { en: { title: 'Hello from e2e', body: 'Published by the e2e suite.' } } };
    const edited = { ...live, notices: [notice] };
    await editor.fill(JSON.stringify(edited, null, 2));
    await expect(screen.getByText('Valid', { exact: true })).toBeVisible();
    await expect(screen.getByText('Unsaved changes')).toBeVisible();

    await screen.getByRole('button', 'Publish revision 2').tap();
    await expect(screen.getByText(/^Published revision 2\./)).toBeVisible();
    await expect(screen.getByText('Live: revision 2')).toBeVisible();
    const history = screen.getByRole('listitem').filter({ hasText: 'Revision 2' });
    await expect(history.getByText('live')).toBeVisible();
    await expect(screen.getByRole('listitem').filter({ hasText: 'Revision 1' })).toBeVisible();
    expect(await services.platform.manifestRevisions(slug)).toEqual([1, 2]);

    // What an app reads: 200 with the revision as ETag, then 304 for the same ETag.
    const first = await request.get(api('/v1/manifest'), { headers: keyHeader(publicKey) });
    expect(first.status).toBe(200);
    // The Supabase gateway may weaken the ETag (W/"r2"); the API accepts both forms.
    expect(first.headers.etag).toMatch(/^(W\/)?"r2"$/);
    const manifest = await first.json<Record<string, unknown>>();
    expect(manifest).toMatchObject({ schemaVersion: 1, app: slug, manifestVersion: 2, notices: [notice] });
    const again = await request.get(api('/v1/manifest'), { headers: keyHeader(publicKey, { 'if-none-match': first.headers.etag! }) });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
  });
});

describe('feedback', { session: 'owner', tags: ['feedback'] }, () => {
  test('a report from the API reaches the inbox without its screenshot on Free; the reply reaches the thread', async ({ app, request, screen, services }) => {
    const slug = await services.platform.slug(APP);
    const runId = await services.platform.runId;
    const { publicKey } = await services.platform.project(slug);
    const id = `e2e-${runId}-bug-1`;
    const message = `E2E ${runId}: the export button does nothing`;

    const sent = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: report(id, message, 1) });
    expect(sent.status).toBe(201);
    const { threadToken, attachmentsDropped } = await sent.json<{ threadToken: string; attachmentsDropped?: number }>();
    expect(threadToken).toMatch(/^[0-9a-f]{48}$/);
    expect(attachmentsDropped).toBe(1);
    expect(await services.platform.report(slug, id)).toMatchObject({ status: 'new', attachments: 0, storedObjects: 0 });
    // The same report id again is a retry, not new feedback.
    const retried = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: report(id, message, 1) });
    expect(retried.status).toBe(201);
    expect((await retried.json<{ threadToken: string }>()).threadToken).toBe(threadToken);

    await app.open(`/p/${slug}/feedback`);
    await expect(screen.getByRole('heading', 'Feedback')).toBeVisible();
    await expect(screen.getByRole('link', /^new/).filter({ hasText: '1' })).toBeVisible();
    await screen.getByRole('link', message).tap();
    await expect(screen.getByRole('heading', message)).toBeVisible();
    await expect(screen.getByText(/^Attachments \(/)).toHaveCount(0);

    const reply = `Thanks from the e2e suite (${runId}). Fixed in 1.0.1.`;
    const editor = screen.getByRole('textbox', 'Reply');
    await editor.tap();
    await editor.pressSequentially(reply);
    await screen.getByRole('button', 'Send reply').tap();
    await expect(screen.getByText(reply)).toBeVisible();
    await expect(screen.getByRole('button', 'replied', { pressed: true })).toBeVisible();

    // What the app's feedback thread shows: the team's reply.
    const thread = await request.get(api(`/v1/threads/${threadToken}`), { headers: keyHeader(publicKey) });
    expect(thread.status).toBe(200);
    const messages = await thread.json<{ from: string; body: string }[]>();
    expect(messages.filter((m) => m.from === 'team').map((m) => m.body)).toContain(reply);

    // The user answers from the app; the dashboard shows it.
    const answer = `Works now, thanks (${runId}).`;
    const answered = await request.post(api(`/v1/threads/${threadToken}`), { headers: keyHeader(publicKey), json: { body: answer } });
    expect(answered.status).toBe(204);
    await app.open(`/p/${slug}/feedback/${id}`);
    await expect(screen.getByText(answer)).toBeVisible();
  });
});

describe('settings', { session: 'owner', tags: ['settings'] }, () => {
  test('notification preferences persist', async ({ app, browser, screen, services }) => {
    const slug = await services.platform.slug(APP);
    await app.open(`/p/${slug}/settings`);
    await expect(screen.getByRole('heading', 'Settings')).toBeVisible();
    // The page has two forms with a Save button (rename, notifications): use the notifications one.
    const save = browser.locator('form:has(input[name="feedback"]) button[type="submit"]');
    const feedback = screen.getByRole('checkbox', /^New feedback/);
    const replies = screen.getByRole('checkbox', /^Replies from users/);
    // Onboarding turned both off for this run.
    await expect(feedback).not.toBeChecked();
    await expect(replies).not.toBeChecked();

    await feedback.check();
    await save.tap();
    await expect(screen.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
    expect(await services.platform.preferences(slug)).toEqual({ feedback: true, replies: false });
    await app.open(`/p/${slug}/settings`);
    await expect(screen.getByRole('checkbox', /^New feedback/)).toBeChecked();
    await expect(screen.getByRole('checkbox', /^Replies from users/)).not.toBeChecked();

    // And back off, so the rest of the run sends no mail.
    await screen.getByRole('checkbox', /^New feedback/).uncheck();
    await save.tap();
    await expect(screen.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
    expect(await services.platform.preferences(slug)).toEqual({ feedback: false, replies: false });
  });
});

describe('API limits', { tags: ['api'] }, () => {
  test('an oversized report is a 413, a made-up key a 401', async ({ request, services }) => {
    const { publicKey } = await services.platform.project(await services.platform.slug(APP));
    const runId = await services.platform.runId;

    const long = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: report(`e2e-${runId}-long`, 'x'.repeat(8001)) });
    expect(long.status).toBe(413);
    expect(await long.json()).toEqual({ error: 'report.message is longer than 8000 characters' });

    const many = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: report(`e2e-${runId}-many`, 'four screenshots', 4) });
    expect(many.status).toBe(413);
    expect(await many.json()).toEqual({ error: 'at most 3 attachments' });

    const gif = report(`e2e-${runId}-gif`, 'a gif', 1);
    gif.report.attachments![0]!.contentType = 'image/gif';
    const wrongType = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: gif });
    expect(wrongType.status).toBe(415);

    const fakeManifest = await request.get(api('/v1/manifest'), { headers: keyHeader(FAKE_KEY) });
    expect(fakeManifest.status).toBe(401);
    expect(await fakeManifest.json()).toEqual({ error: 'unknown key' });

    const fakeReport = await request.post(api('/v1/reports'), { headers: keyHeader(FAKE_KEY), json: report(`e2e-${runId}-fake`, 'who am I') });
    expect(fakeReport.status).toBe(401);

    const malformed = await request.get(api('/v1/manifest'), { headers: keyHeader('not-a-key') });
    expect(malformed.status).toBe(401);
    expect(await malformed.json()).toEqual({ error: 'missing or malformed x-platform-key' });
    // Nothing above stored a report.
    expect(await services.platform.report(await services.platform.slug(APP), `e2e-${runId}-long`)).toBeNull();
  });
});

describe('billing', { session: 'owner', tags: ['billing'] }, () => {
  test('Free with usage against its limits; Upgrade opens Stripe Checkout', async ({ app, browser, screen, services }) => {
    const slug = await services.platform.slug(APP);
    await app.open(`/p/${slug}/billing`);
    await expect(screen.getByRole('heading', 'Billing')).toBeVisible();
    await expect(screen.getByText('Free plan.')).toBeVisible();
    const usage = screen.getByRole('table').first();
    await expect(usage.getByRole('row').filter({ hasText: 'Apps' })).toContainText('1');
    await expect(usage.getByRole('row').filter({ hasText: 'Apps' })).toContainText('near limit');
    await expect(usage.getByRole('row').filter({ hasText: 'Monthly active installs' })).toContainText('1,000');
    await expect(usage.getByRole('row').filter({ hasText: 'Screenshots with feedback' })).toContainText('Not included');
    await expect(usage.getByRole('row').filter({ hasText: 'History' })).toContainText('30 days');

    await screen.getByRole('button', 'Upgrade to Pro, monthly').tap();
    await browser.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 30_000 });
    expect(await services.platform.account()).toMatchObject({ plan: 'free' });
  });

  test(
    'test card checkout turns on Pro after the webhook; screenshots are kept; cancel in the portal; withdraw',
    { tags: ['stripe'], timeout: 240_000, skip: STRIPE_SKIP },
    async ({ app, browser, request, screen, services }) => {
      const slug = await services.platform.slug(APP);
      const runId = await services.platform.runId;
      await app.open(`/p/${slug}/billing`);
      await screen.getByRole('button', 'Upgrade to Pro, monthly').tap();
      await browser.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 30_000 });

      // Stripe Checkout (sandbox). The form is an embedded frame; the email comes from the account.
      const form = browser.frameLocator('iframe[title="Secure embedded form frame"]');
      await form.getByRole('button', 'Card').tap();
      await form.getByRole('textbox', 'Card number').fill('4242 4242 4242 4242');
      await form.getByRole('textbox', 'Expiration (MM/YY)').fill('12 / 34');
      await form.getByRole('textbox', 'Security code').fill('123');
      await form.getByRole('textbox', 'Name on card').fill('E2E Tester');
      await form.getByRole('combobox', 'Country').selectOption('Austria');
      await form.getByRole('button', 'Pay and subscribe').tap();

      await browser.waitForURL(new RegExp(`/p/${slug}/billing\\?checkout=success`), { timeout: 60_000 });
      await expect(screen.getByText(/^Thank you! Pro turns on/)).toBeVisible();
      await expect.poll(async () => (await services.platform.account()).plan, { timeout: 45_000, interval: 2_000 }).toBe('pro');
      await app.open(`/p/${slug}/billing`);
      await expect(screen.getByText(/^Pro, renews /)).toBeVisible();
      await expect(screen.getByRole('table').first().getByRole('row').filter({ hasText: 'Screenshots with feedback' })).toContainText('Included');

      // On Pro the API keeps screenshots.
      const { publicKey } = await services.platform.project(slug);
      const id = `e2e-${runId}-pro-1`;
      const sent = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: report(id, `E2E ${runId}: on Pro`, 1) });
      expect(sent.status).toBe(201);
      expect(await sent.json()).not.toHaveProperty('attachmentsDropped');
      expect(await services.platform.report(slug, id)).toMatchObject({ attachments: 1, storedObjects: 1 });
      // A stored screenshot must really be an image: the bytes are sniffed.
      const fake = report(`e2e-${runId}-pro-fake`, 'not really a png', 1);
      fake.report.attachments![0]!.data = Buffer.from('GIF89a, not a png at all').toString('base64');
      const sniffed = await request.post(api('/v1/reports'), { headers: keyHeader(publicKey), json: fake });
      expect(sniffed.status).toBe(415);

      // Cancel in the Stripe customer portal: Pro stays until the period ends.
      await screen.getByRole('button', 'Manage billing').tap();
      await browser.waitForURL(/^https:\/\/billing\.stripe\.com\//, { timeout: 30_000 });
      await screen.getByRole('link', /^IAUTI Platform Pro/).tap();
      await screen.getByRole('link', 'Cancel plan').tap();
      await expect(screen.getByRole('heading', 'Review your changes')).toBeVisible();
      await screen.getByRole('button', 'Cancel plan').tap();
      await expect(screen.getByRole('heading', 'Plan canceled')).toBeVisible({ timeout: 30_000 });
      await expect.poll(async () => (await services.platform.account()).cancelAtPeriodEnd, { timeout: 45_000, interval: 2_000 }).toBe(true);
      await app.open(`/p/${slug}/billing`);
      await expect(screen.getByText(/^Pro until .+, then Free\.$/)).toBeVisible();

      // The EU withdrawal (within 14 days of subscribing): Pro ends now, a pro-rata refund, Free.
      await screen.getByRole('link', 'Withdraw from contract here').tap();
      await expect(screen.getByRole('heading', 'Withdraw from contract')).toBeVisible();
      await expect(screen.getByRole('textbox', 'Contract')).toHaveValue(/^IAUTI Platform Pro, monthly, since /);
      await expect(screen.getByRole('textbox', /^Email for the confirmation/)).not.toHaveValue('');
      await screen.getByRole('textbox', 'Your name').fill('E2E Tester');
      await screen.getByRole('button', 'Confirm withdrawal').tap();
      await browser.waitForURL(new RegExp(`/p/${slug}/billing\\?withdrawn=1`), { timeout: 60_000 });
      await expect(screen.getByText(/^We received your withdrawal on /)).toBeVisible();
      // Withdrawn on the day of subscribing: one started day is kept, the rest refunded.
      const withdrawal = await services.platform.withdrawal();
      expect(withdrawal).toMatchObject({ status: 'completed', refundStatus: expect.stringMatching(/^(succeeded|pending)$/), refundReason: 'withdrawal' });
      expect(withdrawal!.refundAmount).toBeGreaterThan(0);
      await expect.poll(async () => (await services.platform.account()).plan, { timeout: 45_000, interval: 2_000 }).toBe('free');
      await app.open(`/p/${slug}/billing`);
      await expect(screen.getByText('Free plan.')).toBeVisible();
      await expect(screen.getByRole('link', 'Withdraw from contract here')).not.toBeVisible();
    },
  );
});

describe('agent checks', { session: 'owner', tags: ['agent'] }, () => {
  test.skipIf(!HAS_MODEL)('the agent finds the public key and the plan from the sidebar', async ({ agent, app, screen, services }) => {
    const slug = await services.platform.slug(APP);
    const { publicKey } = await services.platform.project(slug);
    await app.open(`/p/${slug}`);
    await agent.act('Open the project settings from the sidebar');
    await expect(screen.getByRole('heading', 'Settings')).toBeVisible();
    await expect(screen.getByText(publicKey).first()).toBeVisible();
    await agent.act('Open the billing page from the sidebar');
    await expect(screen.getByRole('heading', 'Billing')).toBeVisible();
    await agent.assert('The page shows which plan the account is on and a Usage table with rows for Apps and Monthly active installs');
  });
});
