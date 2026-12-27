import { describe, expect, test } from '../support/test.ts';

describe('signed out', { tags: ['public'] }, () => {
  test('the home page is the landing page and Start free opens sign-in', async ({ app, screen, browser }) => {
    await app.open('/');
    await expect(browser).toHaveTitle(/decide which app versions may run/);
    await expect(screen.getByRole('heading', 'Old app versions break things. Decide which ones may run.')).toBeVisible();
    await expect(screen.getByText('€19', { exact: true })).toBeVisible();
    await screen.getByRole('link', 'Start free').first().click();
    await expect(browser).toHaveURL(/\/login$/);
  });

  test('the examples switch between situations', async ({ app, screen }) => {
    await app.open('/');
    await expect(screen.getByRole('heading', 'Version 2.3.0 can lose drafts.')).toBeVisible();
    await expect(screen.getByRole('heading', 'Your backend is down for two hours.')).toBeHidden();
    await screen.getByRole('tab', 'Maintenance on Saturday').click();
    await expect(screen.getByRole('heading', 'Your backend is down for two hours.')).toBeVisible();
    await expect(screen.getByRole('heading', 'Version 2.3.0 can lose drafts.')).toBeHidden();
  });

  test('the German landing and legal pages, and the language switch', async ({ app, browser, screen }) => {
    await app.open('/de');
    await expect(screen.getByRole('heading', 'Alte App-Versionen machen Probleme. Entscheiden Sie, welche laufen dürfen.')).toBeVisible();
    await expect(browser.locator('html')).toHaveAttribute('lang', 'de');
    await screen.getByRole('link', 'AGB').first().click();
    await expect(browser).toHaveURL(/\/de\/terms$/);
    await expect(screen.getByRole('heading', 'Allgemeine Geschäftsbedingungen')).toBeVisible();
    await screen.getByRole('link', 'EN').click();
    await expect(browser).toHaveURL(/\/terms$/);
    await expect(screen.getByRole('heading', 'Terms of service')).toBeVisible();
    await expect(browser.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('the login page renders', async ({ app, screen, browser }) => {
    await app.open('/login');
    await expect(browser).toHaveTitle(/Sign in/);
    await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
    await expect(screen.getByLabel('Email')).toBeVisible();
    await expect(screen.getByRole('button', 'Email me a sign-in code')).toBeEnabled();
  });

  test('a project page redirects to /login with next', async ({ app, browser, screen }) => {
    await app.open('/p/e2e-not-signed-in/feedback');
    await expect(browser).toHaveURL(/\/login\?next=%2Fp%2Fe2e-not-signed-in%2Ffeedback$/);
    await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
  });

  test('a bad magic link lands on /login with the error', async ({ app, browser, screen }) => {
    await app.open('/auth/callback?token_hash=0000000000000000000000000000000000000000000000000000000000&type=magiclink');
    await expect(browser).toHaveURL(/\/login\?error=/);
    await expect(screen.getByRole('button', 'Email me a sign-in code')).toBeVisible();
  });
});
