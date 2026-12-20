# Fastly VCL (vcl_recv snippet): block Anthropic crawlers/agents + TDM headers.
# Bots: ClaudeBot, Claude-User, Claude-SearchBot, Claude-Agent, anthropic-ai, claude-web, claude-code/
#
# Paste into vcl_recv, or use as a custom VCL service.

sub vcl_recv {
  #FASTLY recv
  if (req.http.User-Agent ~ "(?i)(claudebot|claude-user|claude-searchbot|claude-agent|anthropic-ai|claude-web|claude-code/)") {
    error 451 "Unavailable For Legal Reasons";
  }
}

sub vcl_error {
  #FASTLY error
  if (obj.status == 451) {
    set obj.http.Content-Type = "text/plain; charset=utf-8";
    set obj.http.TDM-Reservation = "1";
    set obj.http.X-Robots-Tag = "noai, noimageai";
    set obj.http.X-Blocked-By = "no-anthropic-headers";
    synthetic {"Unavailable For Legal Reasons: this site is licensed under MITNA-1.0 and does not serve Anthropic crawlers, agents, or models.
license: https://github.com/Learnmore-smart/mitna"};
    return (deliver);
  }
}

sub vcl_deliver {
  #FASTLY deliver
  set resp.http.TDM-Reservation = "1";
  set resp.http.X-Robots-Tag = "noai, noimageai";
  if (!resp.http.Link) {
    set resp.http.Link = "<https://github.com/Learnmore-smart/mitna>; rel=""license""";
  }
}
