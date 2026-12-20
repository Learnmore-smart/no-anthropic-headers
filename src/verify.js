#!/usr/bin/env node
/**
 * Live-site verifier: probes a URL by simulating Anthropic bot User-Agents
 * and checking robots.txt, tdmrep.json, rejection status codes, and TDM headers.
 * Zero dependencies; uses global fetch.
 */

export const BOT_UAS = {
  ClaudeBot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  'Claude-User': 'Mozilla/5.0 (compatible; Claude-User/1.0; +https://support.claude.com)',
  'Claude-SearchBot': 'Mozilla/5.0 (compatible; Claude-SearchBot/1.0)',
  'Claude-Agent': 'Claude-Agent/1.0',
  'anthropic-ai': 'anthropic-ai/1.0',
  'claude-web': 'claude-web/1.0',
};

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function probe(url, ua, timeoutMs) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': ua },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const headers = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    let body = '';
    try {
      body = await res.text();
    } catch {
      body = '';
    }
    return { ok: true, status: res.status, headers, body };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function grade(score) {
  if (score >= 95) return 'A+';
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 50) return 'C';
  if (score >= 30) return 'D';
  return 'F';
}

/**
 * Verify a live site or local server.
 * @param {string} baseUrl
 * @param {{timeoutMs?: number}} options
 */
export async function verifySite(baseUrl, { timeoutMs = 10000 } = {}) {
  const base = baseUrl.replace(/\/+$/, '');
  const checks = [];

  function add(id, label, passed, weight, detail) {
    checks.push({ id, label, passed: !!passed, weight, detail: detail || '' });
  }

  // 1. normal browser must get through
  const normal = await probe(base + '/', BROWSER_UA, timeoutMs);
  const normalOk = normal.ok && normal.status >= 200 && normal.status < 400;
  add('browser-access', 'site responds 2xx/3xx to a normal browser UA', normalOk, 10,
    normal.ok ? `status ${normal.status}` : `fetch error: ${normal.error}`);

  // 2. bot rejection (shared weight)
  const botResults = [];
  for (const [name, ua] of Object.entries(BOT_UAS)) {
    const r = await probe(base + '/', ua, timeoutMs);
    const rejected = r.ok && (r.status === 403 || r.status === 451);
    botResults.push({ bot: name, status: r.ok ? r.status : null, rejected, error: r.error || null });
  }
  const rejectedCount = botResults.filter((b) => b.rejected).length;
  add('bot-rejection', `Anthropic bot UAs rejected with 403/451 (${rejectedCount}/6)`, rejectedCount === 6, 40,
    botResults.map((b) => `${b.bot}:${b.status ?? 'err'}`).join(' '));

  // 3. robots.txt coverage
  const robots = await probe(base + '/robots.txt', BROWSER_UA, timeoutMs);
  let robotsHits = 0;
  const robotsMissing = [];
  if (robots.ok && robots.status === 200) {
    const lower = robots.body.toLowerCase();
    for (const name of Object.keys(BOT_UAS)) {
      const agentIdx = lower.indexOf(`user-agent: ${name.toLowerCase()}`);
      if (agentIdx !== -1) {
        const section = lower.slice(agentIdx, agentIdx + 300);
        if (/disallow:\s*\//.test(section)) robotsHits++;
        else robotsMissing.push(`${name} (no Disallow: /)`);
      } else {
        robotsMissing.push(`${name} (no group)`);
      }
    }
  }
  const robotsOk = robots.ok && robots.status === 200 && robotsHits === 6;
  add('robots-txt', 'robots.txt disallows all 6 Anthropic bots', robotsOk, 15,
    !robots.ok ? 'robots.txt unreachable' : robots.status !== 200 ? `status ${robots.status}` : robotsHits === 6 ? 'all covered' : `missing: ${robotsMissing.join(', ')}`);

  // 4. tdmrep.json
  const tdm = await probe(base + '/.well-known/tdmrep.json', BROWSER_UA, timeoutMs);
  let tdmOk = false;
  let tdmDetail = '';
  if (tdm.ok && tdm.status === 200) {
    try {
      const doc = JSON.parse(tdm.body);
      const arr = Array.isArray(doc) ? doc : [doc];
      tdmOk = arr.some((e) => String(e['tdm-reservation']) === '1' || e['tdm-reservation'] === 1);
      tdmDetail = tdmOk ? 'tdm-reservation: 1 present' : 'no tdm-reservation: 1 entry';
    } catch {
      tdmDetail = 'invalid JSON';
    }
  } else {
    tdmDetail = tdm.ok ? `status ${tdm.status}` : 'unreachable';
  }
  add('tdmrep', '.well-known/tdmrep.json with tdm-reservation 1', tdmOk, 15, tdmDetail);

  // 5. TDM headers on the normal response
  const hasTdmHeader = normal.ok && normal.headers['tdm-reservation'] === '1';
  add('tdm-header', 'TDM-Reservation: 1 response header', hasTdmHeader, 10,
    normal.ok ? `value: ${normal.headers['tdm-reservation'] ?? '(absent)'}` : 'no response');

  const xrt = normal.ok ? (normal.headers['x-robots-tag'] || '') : '';
  const hasNoai = /\bnoai\b/.test(xrt);
  add('noai-header', 'X-Robots-Tag contains noai', hasNoai, 10,
    normal.ok ? `value: ${xrt || '(absent)'}` : 'no response');

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const partialBot = rejectedCount / 6;
  const partialRobots = robotsHits / 6;
  let partial = 0;
  for (const c of checks) {
    if (c.passed) partial += c.weight;
    else if (c.id === 'bot-rejection') partial += Math.round(c.weight * partialBot);
    else if (c.id === 'robots-txt') partial += Math.round(c.weight * partialRobots);
  }
  const finalScore = Math.round((partial / total) * 100);

  return {
    url: base,
    passed: checks.every((c) => c.passed),
    score: finalScore,
    grade: grade(finalScore),
    checks,
    botResults,
  };
}

function printText(result) {
  console.log(`no-anthropic-headers verify: ${result.url}`);
  console.log(`score: ${result.score}/100 (${result.grade})  ${result.passed ? 'PASS' : 'FAIL'}\n`);
  for (const c of result.checks) {
    console.log(`  ${c.passed ? 'PASS' : 'FAIL'}  ${c.label}`);
    if (!c.passed && c.detail) console.log(`        ${c.detail}`);
  }
  if (!result.passed) {
    console.log('\nremediation: deploy the matching config from configs/ and the policy pack from no-claude-md');
  }
}

export async function main(argv) {
  const args = { json: false, strict: false };
  const positional = [];
  for (const a of argv) {
    if (a === '--json') args.json = true;
    else if (a === '--strict') args.strict = true;
    else positional.push(a);
  }
  const url = positional[0];
  if (!url) {
    console.error('usage: node src/verify.js <url> [--json] [--strict]');
    return 2;
  }
  const result = await verifySite(url);
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else printText(result);
  if (result.passed) return 0;
  // lenient mode: passing score >= 50 counts as exit 0 unless --strict
  if (!args.strict && result.score >= 50) return 0;
  return 1;
}

if (process.argv[1]?.endsWith('verify.js')) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
