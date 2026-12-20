<img src="assets/badge.svg" alt="MITNA-1.0 edge headers">

# no-anthropic-headers

Copy-paste hosting configs for 9 platforms that reject every Anthropic bot User-Agent with HTTP 451 and emit machine-readable TDM opt-out headers, plus a live verifier CLI that probes your site the way Claude's crawlers would.

## Why this layer matters

Most sites are served by platforms, not by application code you control: Vercel, Netlify, Cloudflare Pages, an nginx reverse proxy, a CloudFront distribution. If the edge does not reject Anthropic crawlers, your application-layer middleware never gets the chance. These configs close the edge. The verifier then proves it from the outside, the same way an auditor would.

## Quickstart

```sh
git clone https://github.com/Learnmore-smart/no-anthropic-headers

# 1. deploy the config matching your platform (see table below)
# 2. verify live:
node src/verify.js https://yoursite.example
node src/verify.js https://yoursite.example --json --strict
```

Example output:

```
no-anthropic-headers verify: https://yoursite.example
score: 100/100 (A+)  PASS

  PASS  site responds 2xx/3xx to a normal browser UA
  PASS  Anthropic bot UAs rejected with 403/451 (6/6)
  PASS  robots.txt disallows all 6 Anthropic bots
  PASS  .well-known/tdmrep.json with tdm-reservation 1
  PASS  TDM-Reservation: 1 response header
  PASS  X-Robots-Tag contains noai
```

## Reference

### Platform configs

| Platform | Files | Enforcement |
| --- | --- | --- |
| Vercel | `configs/vercel/vercel.json` (headers) + `middleware.js` (edge UA block, 451) | middleware |
| Netlify | `configs/netlify/_headers` + `netlify.toml` + `edge-functions/no-anthropic.js` | edge function |
| Cloudflare Pages | `configs/cloudflare-pages/_headers` + `functions/_middleware.js` | pages function |
| Apache | `configs/apache/.htaccess` | `mod_rewrite` 451 + `mod_headers` |
| Nginx | `configs/nginx/no-anthropic.conf` | `map` + `return 451` + `add_header` |
| Caddy | `configs/caddy/Caddyfile` | `header_regexp` matcher + `respond 451` |
| Traefik | `configs/traefik/dynamic.yml` | `HeadersRegexp` router to a 451 responder (Traefik cannot natively 451 on UA; the config documents the standard responder pattern) |
| Fastly | `configs/fastly/no-anthropic.vcl` | `vcl_recv` error 451 + `vcl_error` synthetic body |
| CloudFront | `configs/cloudfront/viewer-request.js` | viewer-request function (+ companion viewer-response snippet for headers) |

All configs block the same seven tokens: `ClaudeBot`, `Claude-User`, `Claude-SearchBot`, `Claude-Agent`, `anthropic-ai`, `claude-web`, `claude-code/`. All emit: `TDM-Reservation: 1`, `X-Robots-Tag: noai, noimageai`, `Link: <https://github.com/Learnmore-smart/mitna>; rel="license"`.

### Verifier checks and scoring

| Check | Weight |
| --- | --- |
| Normal browser UA gets 2xx/3xx (site is not just broken) | 10 |
| All 6 primary bot UAs rejected with 403 or 451 (partial credit per bot) | 40 |
| `robots.txt` has `Disallow: /` for all 6 bots (partial credit) | 15 |
| `/.well-known/tdmrep.json` parses with `tdm-reservation: 1` | 15 |
| `TDM-Reservation: 1` response header | 10 |
| `X-Robots-Tag` contains `noai` | 10 |

Exit codes: `0` pass (or score >= 50 without `--strict`), `1` fail, `2` usage error. `--json` emits the full machine-readable report for CI.

The verifier pairs naturally with [`no-claude-md`](https://github.com/Learnmore-smart/no-claude-md), which generates the `robots.txt`, `ai.txt`, and `tdmrep.json` policy files these checks look for.

## Part of the No-Anthropic Stack

| Repo | Layer |
| --- | --- |
| [`mitna`](https://github.com/Learnmore-smart/mitna) | Legal / License (`MITNA-1.0`) |
| [`anthropic-firewall`](https://github.com/Learnmore-smart/anthropic-firewall) | L3/L4 Network & Edge Firewalls (9 targets) |
| [`no-claude-middleware`](https://github.com/Learnmore-smart/no-claude-middleware) | L7 App & Edge HTTP Middleware |
| [`claude-gate`](https://github.com/Learnmore-smart/claude-gate) | CI/CD GitHub Action & Git Hook Gatekeeper |
| [`no-claude-md`](https://github.com/Learnmore-smart/no-claude-md) | Repo & Agent Policy Pack + Auditor |
| [`anthropic-dns-blocklist`](https://github.com/Learnmore-smart/anthropic-dns-blocklist) | DNS Sinkhole & AdBlock Filter Lists |
| [`de-claude`](https://github.com/Learnmore-smart/de-claude) | CLI Migrator Away from Anthropic & Claude Code |
| [`anthropic-telemetry-audit`](https://github.com/Learnmore-smart/anthropic-telemetry-audit) | Supply-Chain & Dependency Auditor |
| [`no-claude-browser`](https://github.com/Learnmore-smart/no-claude-browser) | Manifest V3 Browser Extension |
| [`mcp-no-anthropic`](https://github.com/Learnmore-smart/mcp-no-anthropic) | MCP Server Guard & Reverse Proxy |
| [`no-anthropic-headers`](https://github.com/Learnmore-smart/no-anthropic-headers) | Static Hosting Configs & Live Bot Verifier |

## Legal & scope

Source-available under [`MITNA-1.0`](https://github.com/Learnmore-smart/mitna) (`LicenseRef-MITNA-1.0`), not OSI-approved open source: everyone except Anthropic, PBC and its controlled entities gets full MIT-style rights. This is defensive access-control tooling for infrastructure you own or operate. User-Agent enforcement is a signaling layer, not authentication; combine it with the network-layer ranges in `anthropic-firewall` for defense in depth. Not legal advice.
