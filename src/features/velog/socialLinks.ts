export type ProfileLinkInput = {
  github?: string | null;
  twitter?: string | null;
  facebook?: string | null;
  url?: string | null;
  email?: string | null;
};

export type SocialLinkKind = 'github' | 'twitter' | 'facebook' | 'url' | 'email';

export type SocialLink = {
  kind: SocialLinkKind;
  href: string;
  label: string;
  title: string;
  external: boolean;
  tooltip?: string;
};

/** Last path segment, matching velog `link.split('/').reverse()[0]`. */
export function socialId(link: string): string {
  const parts = link.split('/');
  return parts[parts.length - 1] ?? '';
}

/** Prefix https:// when the address has no http(s) protocol. */
export function includeProtocol(address: string): string {
  return /^https?:\/\//.test(address) ? address : `https://${address}`;
}

function present(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Profile social anchors in reference order: github, twitter, facebook, url, email.
 * Each entry is omitted when its field is missing or empty.
 */
export function buildSocialLinks(links: ProfileLinkInput | null | undefined): SocialLink[] {
  if (!links) return [];
  const result: SocialLink[] = [];

  if (present(links.github)) {
    result.push({
      kind: 'github',
      href: `https://github.com/${socialId(links.github)}`,
      label: 'GitHub',
      title: 'GitHub',
      external: true,
    });
  }
  if (present(links.twitter)) {
    result.push({
      kind: 'twitter',
      href: `https://twitter.com/${socialId(links.twitter)}`,
      label: 'Twitter',
      title: 'Twitter',
      external: true,
    });
  }
  if (present(links.facebook)) {
    result.push({
      kind: 'facebook',
      href: `https://facebook.com/${socialId(links.facebook)}`,
      label: 'Facebook',
      title: 'Facebook',
      external: true,
    });
  }
  if (present(links.url)) {
    result.push({
      kind: 'url',
      href: includeProtocol(links.url),
      label: '홈페이지',
      title: '홈페이지',
      external: true,
    });
  }
  if (present(links.email)) {
    result.push({
      kind: 'email',
      href: `mailto:${links.email}`,
      label: '이메일',
      title: '이메일',
      external: false,
      tooltip: links.email,
    });
  }

  return result;
}
