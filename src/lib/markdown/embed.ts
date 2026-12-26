type Embed =
  | { service: 'youtube' | 'twitter' | 'codesandbox'; code: string }
  | { service: 'codepen'; code: string; penPath: string };

function twitterEmbed(code: string): Embed | null {
  const status = /^(?:(\w+|i\/web)\/status\/)?(\d{1,20})\/?(?:\?.*)?$/.exec(code);
  if (!status) return null;
  return { service: 'twitter', code: `${status[1] || 'i'}/status/${status[2]}` };
}

function codePenEmbed(code: string): Embed | null {
  const pen = /^([\w-]+)\/(?:pen|embed(\/preview)?)\/([\w-]+)\/?(\?.*)?$/.exec(code);
  if (!pen) return null;
  const [, user, preview = '', id, query = ''] = pen;
  return {
    service: 'codepen',
    code: `${user}/embed${preview}/${id}${query}`,
    penPath: `${user}/pen/${id}`,
  };
}

function fromUrl(value: string): Embed | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.slice(1).replace(/\/$/, '');
  switch (host) {
    case 'x.com':
    case 'twitter.com':
    case 'mobile.twitter.com':
    case 'mobile.x.com':
      return twitterEmbed(path);
    case 'youtu.be':
    case 'youtube.com':
    case 'm.youtube.com':
    case 'youtube-nocookie.com': {
      const params = url.searchParams;
      const id = host === 'youtu.be' ? path : path === 'watch' ? params.get('v')
        : /^(?:embed|shorts|live)\/([\w-]+)$/.exec(path)?.[1];
      if (!id || !/^[\w-]+$/.test(id)) return null;
      params.delete('v');
      const time = params.get('t');
      if (time && /^\d+s?$/.test(time)) {
        params.set('start', time.replace(/s$/, ''));
        params.delete('t');
      }
      return { service: 'youtube', code: id + url.search };
    }
    case 'codesandbox.io': {
      const id = /^(?:embed|s|p\/sandbox)\/([\w-]+)$/.exec(path)?.[1];
      return id ? { service: 'codesandbox', code: id + url.search } : null;
    }
    case 'codepen.io':
      return codePenEmbed(path + url.search);
    default:
      return null;
  }
}

export function parseEmbed(service: string, value: string): Embed | null {
  const code = value.trim();
  if (service === 'x') service = 'twitter';
  if (!code || /[\s<>"\\\[\]]/.test(code)) return null;
  if (/^https?:\/\//i.test(code)) {
    const embed = fromUrl(code);
    return embed?.service === service ? embed : null;
  }
  if (service === 'twitter') return twitterEmbed(code);
  if (service === 'codepen') return codePenEmbed(code);
  if (service === 'youtube' || service === 'codesandbox') {
    return /^[\w-]+(?:\?.*)?$/.test(code) ? { service, code } : null;
  }
  return null;
}

// Convert only a complete share snippet. Never insert its HTML or scripts.
export function pastedEmbed(text: string): string | null {
  const source = text.trim();
  // CodePen includes fallback text and links inside the iframe.
  const frame = /^<iframe\b([^>]*)>([\s\S]*)<\/iframe>$/i.exec(source);
  if (frame && /<\/?iframe\b/i.test(frame[2])) return null;
  const tweet = /^<blockquote\b[^>]*\bclass=["']twitter-tweet["'][^>]*>([\s\S]*?)<\/blockquote>(?:\s*<script\b[^>]*>\s*<\/script>)?$/i.exec(source);
  const href = frame
    ? /\ssrc=["']([^"']+)["']/i.exec(frame[1])?.[1]
    : tweet && Array.from(tweet[1].matchAll(/<a\s[^>]*?\bhref=["']([^"']+)["']/gi)).at(-1)?.[1];
  if (!href) return null;
  const embed = fromUrl(href.replace(/&amp;/g, '&'));
  if (!embed || (embed.service === 'twitter') !== Boolean(tweet)) return null;
  if (frame?.[2].trim() && embed.service !== 'codepen') return null;
  return `!${embed.service}[${embed.code}]`;
}
