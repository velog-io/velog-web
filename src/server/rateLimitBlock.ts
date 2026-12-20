import { gateAnalytics } from "./gateAnalytics";

export function renderRateLimitBlock(country?: string): string {
  const subject = encodeURIComponent("[velog] 학교·회사 공용 IP 차단 문의");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>일시적으로 접속이 제한되었습니다 · velog</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.65 system-ui, sans-serif; }
  body { margin: 0; color: #212529; background: #f8f9fa; word-break: keep-all; }
  main { max-width: 28rem; margin: clamp(1rem, 16vh, 9rem) auto; padding: 1.5rem; }
  h1 { font-size: 1.5rem; line-height: 1.4; letter-spacing: -.03em; }
  h2 { font-size: 1.05rem; margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid #dee2e6; }
  p { margin: .6rem 0; }
  @media (max-width: 400px) { h1 { font-size: 1.35rem; } }
  a { color: #087f5b; font-weight: 600; }
  @media (prefers-color-scheme: dark) {
    body { background: #121212; color: #ececec; }
    h2 { border-color: #343a40; }
    a { color: #63e6be; }
  }
</style>
${gateAnalytics("blocked", country)}
</head>
<body><main>
<img src="/favicons/favicon-96x96.png" width="44" height="44" alt="velog">
<h1>일시적으로 접속이 제한되었습니다</h1>
<p>나중에 다시 시도해 주세요.</p>
<h2>학교나 회사에서 공용 IP를 사용하시나요?</h2>
<p>학교나 회사 이메일로 <a href="mailto:contact@velog.io?subject=${subject}">contact@velog.io</a>에 문의해 주세요.</p>
</main></body>
</html>`;
}
