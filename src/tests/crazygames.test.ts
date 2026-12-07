// The CrazyGames upload (npm run zip:cg, 2026-12-07). Its rules: Escape belongs to their site (it
// leaves their fullscreen), relative paths only, no service worker, nothing pointing back at the
// Vercel page. The Vercel build keeps Escape and its own tags.
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { build } from 'vite';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

async function backsFor(code: string, mode?: string): Promise<number> {
  if (mode) vi.stubEnv('MODE', mode);
  const { KeyQueue } = await import('../core/keys');
  const target = new EventTarget() as unknown as Window;
  const q = new KeyQueue();
  q.attach(target, () => false);
  const e = Object.assign(new Event('keydown'), { code, key: code, repeat: false, ctrlKey: false, metaKey: false, altKey: false });
  target.dispatchEvent(e);
  return q.queue.filter((k) => k.type === 'back').length;
}

describe('Back keys per build', () => {
  it('on CrazyGames, Escape does nothing and Backspace is Back', async () => {
    expect(await backsFor('Escape', 'crazygames')).toBe(0);
    vi.resetModules();
    expect(await backsFor('Backspace', 'crazygames')).toBe(1);
  });
  it('on the web build, Escape is still Back', async () => {
    expect(await backsFor('Escape')).toBe(1);
  });
});

describe('the CrazyGames build output', () => {
  let dir = '', html = '', js = '';
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'tl-cg-'));
    await build({ mode: 'crazygames', logLevel: 'silent', build: { outDir: dir, emptyOutDir: true } });
    html = readFileSync(join(dir, 'index.html'), 'utf8');
    const a = join(dir, 'assets');
    js = readdirSync(a).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(a, f), 'utf8')).join('\n');
  }, 180_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

  it('has no absolute paths in index.html', () => {
    expect(html).not.toMatch(/(href|src)="\/[^/]/);
  });
  it('carries no Vercel canonical, link-preview or manifest tags', () => {
    expect(html).not.toMatch(/rel="canonical"|property="og:|name="twitter:|rel="manifest"/);
    expect(html).not.toContain('vercel.app');
  });
  it('has no service worker and no Escape key', () => {
    expect(js).not.toContain('serviceWorker.register');
    expect(js).not.toContain('"Escape"');
    expect(js).not.toContain('Esc goes back');
  });
});
