// Shared Playwright harness: opens animate.html under the Mason CSP and records any violation.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');
export const root = fileURLToPath(new URL('../../', import.meta.url));

export async function openStudio({ init, path = '/animate.html' } = {}) {
  const server = await serve(root);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const problems = [];
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
    e => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI)));
  if (init) await page.addInitScript(init);
  await page.goto(server.url + path);
  return { page, problems, close: async () => { await browser.close(); await server.close(); } };
}

export const waitReady = page => page.waitForFunction(() => document.body.dataset.stage === 'ready' || document.body.dataset.stage === 'error', null, { timeout: 20000 });
export const setFrame = (page, frame) => page.evaluate(f => { const r = document.getElementById('scrub'); r.value = String(f); r.dispatchEvent(new Event('input', { bubbles: true })); }, frame);
export const snapshot = page => page.evaluate(() => document.querySelector('#stage canvas').toDataURL('image/png'));
