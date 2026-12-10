import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const { user, fixtureResponse } = require('./test-support/csp-supabase-fixture.cjs');
const executablePath = process.env.CHROME_PATH;
const httpOnly = process.argv.includes('--http-only');
if (!httpOnly) assert.ok(executablePath, 'CHROME_PATH is required');
const baseURL = 'http://127.0.0.1:3101';
const server = spawn(process.execPath, [
  '-r', fileURLToPath(new URL('./test-support/csp-supabase-fixture.cjs', import.meta.url)),
  'node_modules/next/dist/bin/next', 'start', '-p', '3101', '--hostname', '127.0.0.1',
], {
  env: { ...process.env, FLEETEASE_CSP_FIXTURE: '1', NEXT_PUBLIC_SUPABASE_URL: 'https://ci-placeholder.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'ci-placeholder-anon-key', SUPABASE_SERVICE_ROLE_KEY: 'ci-placeholder-service-role-key' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', chunk => { serverLog += chunk; process.stdout.write(chunk); });
server.stderr.on('data', chunk => { serverLog += chunk; process.stdout.write(chunk); });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 20; attempt++) {
    try { ready = (await fetch(baseURL, { signal: AbortSignal.timeout(3000) })).ok; } catch {}
    if (ready) break;
    if (server.exitCode !== null) throw new Error(serverLog);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, serverLog);
  console.log('CSP fixture server ready');
  const administrationResponse = await fetch(`${baseURL}/administracion-de-vehiculos-monterrey`);
  assert.equal(administrationResponse.status, 200, 'The new marketing page must use the public root layout');
  assert.ok(!administrationResponse.headers.get('content-security-policy').includes('nonce-'));
  if (httpOnly) {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, exp: expires, aal: 'aal1', amr: [], role: 'authenticated' })}.test-signature`;
    const session = { access_token: token, refresh_token: 'test-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user };
    const response = await fetch(`${baseURL}/dashboard/messages`, { headers: { Cookie: `sb-ci-placeholder-auth-token=base64-${encode(session)}` }, redirect: 'manual', signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    const profileResponse = await fetch(`${baseURL}/api/auth/profile`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(profileResponse.status, 200);
    assert.equal((await profileResponse.json()).profile.id, user.id);
    const policy = response.headers.get('content-security-policy');
    const nonce = policy.match(/'nonce-([^']+)'/)[1];
    assert.ok(response.headers.get('cache-control').includes('no-store'));
    const html = await response.text();
    const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(match => !/\bsrc=/.test(match[1]));
    assert.ok(inlineScripts.length > 0);
    assert.ok(inlineScripts.every(match => match[1].includes(`nonce="${nonce}"`)), 'All inline HTML scripts must match CSP nonce');
    const publicResponse = await fetch(baseURL);
    assert.ok(!publicResponse.headers.get('content-security-policy').includes('nonce-'));
    console.log(`HTTP CSP smoke passed: ${inlineScripts.length} inline scripts match protected nonce; private cache and public HTML verified. Browser hydration is not exercised in HTTP-only mode.`);
  } else {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext();
  await context.route('https://ci-placeholder.supabase.co/**', async route => {
    const request = route.request();
    assert.equal(request.method(), 'GET', 'Fixture must never write');
    await route.fulfill({ json: fixtureResponse(new URL(request.url()), request.headers().accept ?? '') });
  });
  await context.route('**/api/stripe/status', route => route.fulfill({ json: { success: true, plan: 'enterprise', maxVehicles: 100, maxUsers: 100, vehicleCount: 0, subscription: null } }));
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.__cspViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
    });
  });
  const page = await context.newPage();
  page.on('pageerror', error => console.error('Browser page error:', error.message));
  page.on('console', message => { if (message.type() === 'error') console.error('Browser console error:', message.text()); });

  const publicResponse = await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  console.log('Public HTML loaded');
  assert.equal(publicResponse.status(), 200);
  assert.ok(!publicResponse.headers()['content-security-policy'].includes('nonce-'));
  await page.waitForFunction(() => document.documentElement.dataset.feBootHidden === 'true');

  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, exp: expires, aal: 'aal1', amr: [], role: 'authenticated' })}.test-signature`;
  const session = { access_token: accessToken, refresh_token: 'test-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user };
  await context.addCookies([{ name: 'sb-ci-placeholder-auth-token', value: `base64-${encode(session)}`, url: baseURL }]);
  await context.addInitScript(({ session, origin }) => {
    if (window.location.origin !== origin) return;
    window.localStorage.setItem('sb-ci-placeholder-auth-token', JSON.stringify(session));
    window.localStorage.removeItem('fleetease.auth.profile.v1');
  }, { session, origin: baseURL });
  const response = await page.goto(`${baseURL}/dashboard/messages`, { waitUntil: 'domcontentloaded' });
  console.log('Protected HTML loaded', page.url());
  assert.equal(response.status(), 200);
  assert.equal(new URL(page.url()).pathname, '/dashboard/messages');
  const policy = response.headers()['content-security-policy'];
  const nonce = policy.match(/'nonce-([^']+)'/)[1];
  assert.ok(response.headers()['cache-control'].includes('no-store'));
  assert.ok(!policy.split('; ').find(item => item.startsWith('script-src ')).includes("'unsafe-inline'"));
  try {
    await page.getByRole('tab', { name: 'Clientes', exact: true }).waitFor();
  } catch (error) {
    console.error('Protected page URL:', page.url());
    console.error('Protected page text:', (await page.locator('body').innerText()).slice(0, 6000));
    console.error('Protected tab count:', await page.getByRole('tab', { includeHidden: true }).count());
    throw error;
  }
  await page.getByRole('tab', { name: 'Socios', exact: true }).click();
  assert.equal(await page.getByRole('tab', { name: 'Socios', exact: true }).getAttribute('data-state'), 'active');
  assert.equal(new URL(page.url()).pathname, '/dashboard/messages', 'Cold session boot must not redirect the user away');
  assert.equal(await page.getByRole('tab', { name: 'Usuarios', exact: true }).count(), 0);
  assert.equal(await page.locator('a[href="/dashboard/reports/history"]').count(), 0);
  const inlineNonces = await page.locator('script:not([src])').evaluateAll(scripts => scripts.map(script => script.nonce));
  assert.ok(inlineNonces.length > 0);
  assert.ok(inlineNonces.every(value => value === nonce), 'All inline scripts, including Next/theme/boot scripts, need the response nonce');
  const violations = await page.evaluate(() => window.__cspViolations.filter(event => event.directive.startsWith('script-src')));
  assert.deepEqual(violations, [], 'Trusted scripts must hydrate without CSP violations');
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__cspInjectionExecuted = true';
    document.body.appendChild(script);
  });
  assert.equal(await page.evaluate(() => window.__cspInjectionExecuted), undefined, 'Untrusted inline script must be blocked');
  console.log('CSP smoke passed: public hydration, protected hydration, tabs, removed dead actions, matching nonces, private cache, injected script blocked. Supabase is mocked; no real writes.');

  for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${baseURL}/dashboard/clients`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Opciones de exportación' }).click();
    const dialog = page.getByRole('dialog', { name: 'Exportar Datos de Clientes' });
    await dialog.evaluate(async el => {
      await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
    });
    const actions = [
      dialog.getByRole('button', { name: 'Generar Exportación' }),
      dialog.getByRole('link', { name: 'Descargar plantilla CSV' }),
      dialog.getByRole('button', { name: 'Cerrar', exact: true }),
    ];
    for (const action of actions) {
      const box = await action.boundingBox();
      assert.ok(box && box.x >= -1 && box.y >= -1 &&
        box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1,
      `Export action must stay inside ${viewport.width}×${viewport.height}`);
    }

    const scrollable = await dialog.evaluate(el => [...el.querySelectorAll('div')].some(
      child => getComputedStyle(child).overflowY === 'auto' && child.scrollHeight > child.clientHeight,
    ));
    assert.equal(scrollable, true, 'Long export options must scroll inside the dialog');
    const [download] = await Promise.all([page.waitForEvent('download'), actions[1].click()]);
    assert.equal(download.suggestedFilename(), 'plantilla_clientes.csv');
    const content = await readFile(await download.path(), 'utf8');
    assert.match(content.replace(/^\uFEFF/, '').trim(), /^Nombre,Apellidos,Correo electrónico,Teléfono,[^\r\n]+$/);
    await actions[2].click();
    await dialog.waitFor({ state: 'hidden' });
  }
  console.log('Client export browser regression passed: actions visible, options scroll and blank CSV downloads at 320 and 390 px.');
  }
} catch (error) {
  console.error(serverLog);
  throw error;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
