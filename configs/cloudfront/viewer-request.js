// CloudFront Function (viewer-request): reject Anthropic crawlers/agents with 451.
// Bots: ClaudeBot, Claude-User, Claude-SearchBot, Claude-Agent, anthropic-ai, claude-web, claude-code/
// Attach as a viewer-request function. TDM headers belong on viewer-response:
// use the companion response function below in the same file style or a
// CloudFront Response Headers Policy with:
//   TDM-Reservation: 1
//   X-Robots-Tag: noai, noimageai
//   Link: <https://github.com/Learnmore-smart/mitna>; rel="license"

var ANTHROPIC_UA = /claudebot|claude-user|claude-searchbot|claude-agent|anthropic-ai|claude-web|claude-code\//i;

function handler(event) {
  var request = event.request;
  var ua = (request.headers['user-agent'] && request.headers['user-agent'].value) || '';
  if (ANTHROPIC_UA.test(ua)) {
    return {
      statusCode: 451,
      statusDescription: 'Unavailable For Legal Reasons',
      headers: {
        'content-type': { value: 'text/plain; charset=utf-8' },
        'tdm-reservation': { value: '1' },
        'x-robots-tag': { value: 'noai, noimageai' },
        'x-blocked-by': { value: 'no-anthropic-headers' }
      },
      body: 'Unavailable For Legal Reasons: this site is licensed under MITNA-1.0 and does not serve Anthropic crawlers, agents, or models.\nlicense: https://github.com/Learnmore-smart/mitna\n'
    };
  }
  return request;
}

// Companion viewer-response handler (deploy as a second function on viewer-response):
//
// function handler(event) {
//   var response = event.response;
//   response.headers['tdm-reservation'] = { value: '1' };
//   response.headers['x-robots-tag'] = { value: 'noai, noimageai' };
//   response.headers['link'] = { value: '<https://github.com/Learnmore-smart/mitna>; rel="license"' };
//   return response;
// }
