import { describe, expect, test } from '../support/test.ts';

describe('signed out', { tags: ['public'] }, () => {
  test('the login page renders', async ({ app, screen, browser }) => {
    await app.open('/login');
    await expect(browser).toHaveTitle(/Sign in/);
    await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
    await expect(screen.getByLabel('Email')).toBeVisible();
    await expect(screen.getByRole('button', 'Email me a sign-in link')).toBeEnabled();
  });

  test('a project page redirects to /login with next', async ({ app, browser, screen }) => {
    await app.open('/p/e2e-not-signed-in/feedback');
    await expect(browser).toHaveURL(/\/login\?next=%2Fp%2Fe2e-not-signed-in%2Ffeedback$/);
    await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
  });

  test('a bad magic link lands on /login with the error', async ({ app, browser, screen }) => {
    await app.open('/auth/callback?token_hash=0000000000000000000000000000000000000000000000000000000000&type=magiclink');
    await expect(browser).toHaveURL(/\/login\?error=/);
    await expect(screen.getByRole('button', 'Email me a sign-in link')).toBeVisible();
  });
});
