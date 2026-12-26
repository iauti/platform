import { expect, test } from '../support/test.ts';

/**
 * Signs the browser in as the e2e user without email: the platform service generates a magic
 * link with the admin API, the dashboard's /auth/confirm shows it as the sign-in mail would, and
 * Continue posts the hashed token to /auth/callback, which sets the session cookies. Tests that use `session: 'owner'` start signed in.
 */
test.setup('sign in as the e2e user', { sessions: ['owner'] }, async ({ app, browser, screen, services, session }) => {
  await app.open(await services.platform.signInPath('/dashboard'));
  await screen.getByRole('button', 'Continue').click();
  // A user with no app is sent to the wizard.
  await expect(browser).toHaveURL(/\/new$/);
  await expect(screen.getByText(`Signed in as ${services.platform.email}`, { exact: false })).toBeVisible();
  const cookies = await browser.cookies();
  expect(cookies.some((c) => /^sb-.*-auth-token/.test(c.name))).toBe(true);
  await session.save('owner');
});
