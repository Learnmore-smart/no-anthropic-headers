// Vercel Edge Middleware: reject Anthropic crawlers/agents with HTTP 451.
// Deploy as middleware.js (or middleware.ts) at your project root.
// The User-Agent list mirrors the canonical tokens:
// ClaudeBot, Claude-User, Claude-SearchBot, Claude-Agent, anthropic-ai, claude-web, claude-code/

const ANTHROPIC_UA = /claudebot|claude-user|claude-searchbot|claude-agent|anthropic-ai|claude-web|claude-code\//i;

export default function middleware(request) {
  const ua = request.headers.get('user-agent') || '';
  if (ANTHROPIC_UA.test(ua)) {
    return new Response(
      'Unavailable For Legal Reasons: this site is licensed under MITNA-1.0 and does not serve Anthropic crawlers, agents, or models.\nlicense: https://github.com/Learnmore-smart/mitna\n',
      {
        status: 451,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'tdm-reservation': '1',
          'x-robots-tag': 'noai, noimageai',
          'x-blocked-by': 'no-anthropic-headers',
        },
      }
    );
  }
}

export const config = {
  matcher: '/:path*',
};
