import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { verifySite, BOT_UAS } from '../src/verify.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PLATFORM_FILES = [
  'configs/vercel/vercel.json',
  'configs/vercel/middleware.js',
  'configs/netlify/_headers',
  'configs/netlify/netlify.toml',
  'configs/netlify/edge-functions/no-anthropic.js',
  'configs/cloudflare-pages/_headers',
  'configs/cloudflare-pages/functions/_middleware.js',
  'configs/apache/.htaccess',
  'configs/nginx/no-anthropic.conf',
  'configs/caddy/Caddyfile',
  'configs/traefik/dynamic.yml',
  'configs/fastly/no-anthropic.vcl',
  'configs/cloudfront/viewer-request.js',
];

const CORE_BOTS = ['claudebot', 'claude-user', 'claude-searchbot', 'claude-agent', 'anthropic-ai', 'claude-web'];

describe('platform configs', () => {
  test('vercel.json is valid JSON with TDM headers', () => {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'configs/vercel/vercel.json'), 'utf-8'));
    const headerBlock = doc.headers.find((h) => h.source === '/(.*)');
    const keys = headerBlock.headers.map((h) => h.key);
    assert.ok(keys.includes('TDM-Reservation'));
    assert.ok(keys.includes('X-Robots-Tag'));
    assert.ok(keys.includes('Link'));
  });

  test('all 13 platform config files exist across 9 platforms', () => {
    for (const rel of PLATFORM_FILES) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    }
  });

  test('every enforcing config covers all core Anthropic bots', () => {
    // files that implement UA blocking (the pure-headers files are exempt)
    const enforcing = [
      'configs/vercel/middleware.js',
      'configs/netlify/edge-functions/no-anthropic.js',
      'configs/netlify/netlify.toml',
      'configs/cloudflare-pages/functions/_middleware.js',
      'configs/apache/.htaccess',
      'configs/nginx/no-anthropic.conf',
      'configs/caddy/Caddyfile',
      'configs/traefik/dynamic.yml',
      'configs/fastly/no-anthropic.vcl',
      'configs/cloudfront/viewer-request.js',
    ];
    for (const rel of enforcing) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf-8').toLowerCase();
      for (const bot of CORE_BOTS) {
        assert.ok(content.includes(bot), `${rel} missing bot token ${bot}`);
      }
    }
  });

  test('every config emits TDM-Reservation guidance or header', () => {
    for (const rel of PLATFORM_FILES) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf-8');
      assert.ok(/tdm-reservation/i.test(content), `${rel} missing TDM-Reservation`);
    }
  });
});

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

const ANTHROPIC_UA = /claudebot|claude-user|claude-searchbot|claude-agent|anthropic-ai|claude-web/i;

function hardenedServer() {
  const robots = Object.keys(BOT_UAS)
    .map((name) => `User-agent: ${name}\nDisallow: /`)
    .join('\n\n') + '\n';
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(robots);
      return;
    }
    if (url.pathname === '/.well-known/tdmrep.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ location: '/', 'tdm-reservation': 1 }]));
      return;
    }
    const ua = req.headers['user-agent'] || '';
    if (ANTHROPIC_UA.test(ua)) {
      res.writeHead(451, { 'tdm-reservation': '1', 'x-robots-tag': 'noai, noimageai' });
      res.end('unavailable for legal reasons');
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/html',
      'tdm-reservation': '1',
      'x-robots-tag': 'noai, noimageai',
    });
    res.end('<html>hello</html>');
  });
}

function permissiveServer() {
  return http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html>open to everyone</html>');
  });
}

describe('live verification', () => {
  test('hardened server scores 100/100 and passes', async () => {
    const server = hardenedServer();
    const port = await listen(server);
    const result = await verifySite(`http://127.0.0.1:${port}`);
    server.close();
    assert.equal(result.score, 100);
    assert.equal(result.grade, 'A+');
    assert.equal(result.passed, true);
    assert.ok(result.checks.every((c) => c.passed));
  });

  test('permissive server fails with clear diagnostics', async () => {
    const server = permissiveServer();
    const port = await listen(server);
    const result = await verifySite(`http://127.0.0.1:${port}`);
    server.close();
    assert.equal(result.passed, false);
    assert.ok(result.score < 50);
    const browser = result.checks.find((c) => c.id === 'browser-access');
    assert.equal(browser.passed, true, 'permissive site still serves browsers');
    const bots = result.checks.find((c) => c.id === 'bot-rejection');
    assert.equal(bots.passed, false);
    assert.ok(result.botResults.every((b) => !b.rejected));
  });

  test('partial protection earns partial score', async () => {
    // blocks bots but no robots.txt, no tdmrep, no headers
    const server = http.createServer((req, res) => {
      const ua = req.headers['user-agent'] || '';
      if (ANTHROPIC_UA.test(ua)) {
        res.writeHead(451);
        res.end('no');
        return;
      }
      res.writeHead(200);
      res.end('hi');
    });
    const port = await listen(server);
    const result = await verifySite(`http://127.0.0.1:${port}`);
    server.close();
    assert.ok(result.score >= 40 && result.score < 70, `score ${result.score} should reflect bot-only protection`);
  });
});
