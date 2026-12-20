// Cloudflare Pages middleware: reject Anthropic crawlers/agents with HTTP 451.
const ANTHROPIC_UA = /claudebot|claude-user|claude-searchbot|claude-agent|anthropic-ai|claude-web|claude-code\//i;

export async function onRequest(context) {
  const ua = context.request.headers.get('user-agent') || '';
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
  return context.next();
}
