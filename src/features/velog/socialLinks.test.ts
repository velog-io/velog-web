import { describe, expect, test } from 'bun:test';
import { buildSocialLinks, includeProtocol, socialId } from './socialLinks';

describe('socialId', () => {
  test('returns the last path segment', () => {
    expect(socialId('velopert')).toBe('velopert');
    expect(socialId('https://github.com/acme/widgets')).toBe('widgets');
    expect(socialId('https://facebook.com/velog.io/')).toBe('');
  });
});

describe('includeProtocol', () => {
  test('keeps http(s) and prefixes everything else with https', () => {
    expect(includeProtocol('https://example.com')).toBe('https://example.com');
    expect(includeProtocol('http://example.com/path')).toBe('http://example.com/path');
    expect(includeProtocol('velog.io/@user')).toBe('https://velog.io/@user');
  });
});

describe('buildSocialLinks', () => {
  test('builds anchors in reference order and skips unset fields', () => {
    expect(
      buildSocialLinks({
        email: 'hello@velog.io',
        url: 'velog.io',
        facebook: 'https://facebook.com/face',
        twitter: 'https://twitter.com/tw',
        github: 'https://github.com/gh',
      }),
    ).toEqual([
      {
        kind: 'github',
        href: 'https://github.com/gh',
        label: 'GitHub',
        title: 'GitHub',
        external: true,
      },
      {
        kind: 'twitter',
        href: 'https://twitter.com/tw',
        label: 'Twitter',
        title: 'Twitter',
        external: true,
      },
      {
        kind: 'facebook',
        href: 'https://facebook.com/face',
        label: 'Facebook',
        title: 'Facebook',
        external: true,
      },
      {
        kind: 'url',
        href: 'https://velog.io',
        label: '홈페이지',
        title: '홈페이지',
        external: true,
      },
      {
        kind: 'email',
        href: 'mailto:hello@velog.io',
        label: '이메일',
        title: '이메일',
        external: false,
        tooltip: 'hello@velog.io',
      },
    ]);
  });

  test('keeps an existing website protocol and a bare social id', () => {
    expect(buildSocialLinks({ github: 'velopert', url: 'http://blog.example.com' })).toEqual([
      {
        kind: 'github',
        href: 'https://github.com/velopert',
        label: 'GitHub',
        title: 'GitHub',
        external: true,
      },
      {
        kind: 'url',
        href: 'http://blog.example.com',
        label: '홈페이지',
        title: '홈페이지',
        external: true,
      },
    ]);
  });

  test('returns nothing for missing, null, or empty links', () => {
    expect(buildSocialLinks(null)).toEqual([]);
    expect(buildSocialLinks(undefined)).toEqual([]);
    expect(buildSocialLinks({})).toEqual([]);
    expect(buildSocialLinks({ github: '', twitter: null, facebook: undefined, url: '', email: '' })).toEqual(
      [],
    );
  });
});
