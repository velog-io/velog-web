import type { Post } from './types';

export const DEMO_POST_BODY = `# Next.js App Router로 벨로그를 다시 그리다

벨로그의 포스트 뷰는 검색 엔진과 첫 화면 체감 속도가 가장 중요한 페이지입니다.
이 글은 **SSR 마크다운 파이프라인**을 서버 컴포넌트에서 한 번에 렌더링하는 과정을 정리합니다.

> 좋은 기술 블로그는 글이 도착하는 순간부터 읽히기 시작해야 합니다.

## 왜 서버에서 렌더링하는가

기존 클라이언트는 브라우저에서 remark를 다시 돌렸습니다. 이제는 RSC에서 HTML과 TOC를 함께 만들어 내려보냅니다.

| 계층 | 이전 | 지금 |
| --- | --- | --- |
| 마크다운 | 클라이언트 remark | 서버 unified |
| 하이라이트 | Prism (CSR) | Prism (SSR) |
| 수식 | KaTeX CDN | rehype-katex |

### 코드 하이라이트

TypeScript 코드 블록은 Prism으로 서버에서 색을 입힙니다.

\`\`\`typescript
export async function renderMarkdown(markdown: string) {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .process(markdown);

  return String(file);
}
\`\`\`

## 수식도 본문에 녹인다

인라인 공식은 $E = mc^2$ 처럼 자연스럽게 들어갑니다.

블록 수식은 아래와 같습니다.

$$
\\int_{0}^{1} x^{2} \\, dx = \\frac{1}{3}
$$

## 임베드

유튜브 영상도 벨로그 문법 그대로 지원합니다.

!(youtube)[dQw4w9WgXcQ]

끝까지 읽어 주셔서 감사합니다.
`;

export const DEMO_POST: Post = {
  id: 'demo-post-1',
  title: 'Next.js App Router로 벨로그를 다시 그리다',
  body: DEMO_POST_BODY,
  thumbnail: null,
  is_markdown: true,
  is_temp: false,
  is_private: false,
  url_slug: 'nextjs-app-router-velog-ssr',
  likes: 128,
  liked: false,
  views: 2048,
  released_at: '2024-11-12T09:30:00.000Z',
  updated_at: '2024-11-13T02:10:00.000Z',
  short_description:
    '벨로그 포스트 뷰를 Next.js App Router와 서버 마크다운 파이프라인으로 다시 구현한 과정을 소개합니다.',
  tags: ['Next.js', 'SSR', 'Markdown', 'Velog'],
  comments_count: 3,
  user: {
    id: 'user-velopert',
    username: 'velopert',
    is_followed: false,
    profile: {
      id: 'profile-velopert',
      display_name: 'velopert',
      thumbnail: null,
      short_bio: '개발자를 위한 블로그 서비스, 벨로그를 만들고 있습니다.',
      profile_links: {
        github: 'velopert',
        twitter: 'velopert',
        email: 'public.velopert@gmail.com',
        url: 'https://velog.io',
      },
    },
    velog_config: {
      title: 'velopert.log',
    },
  },
  series: {
    id: 'series-ssr',
    name: '벨로그 SSR 리라이트',
    url_slug: 'velog-ssr-rewrite',
    series_posts: [
      {
        id: 'sp-1',
        post: {
          id: 'demo-post-0',
          title: '마이그레이션을 시작하며',
          url_slug: 'start-migration',
          user: { id: 'user-velopert', username: 'velopert' },
        },
      },
      {
        id: 'sp-2',
        post: {
          id: 'demo-post-1',
          title: 'Next.js App Router로 벨로그를 다시 그리다',
          url_slug: 'nextjs-app-router-velog-ssr',
          user: { id: 'user-velopert', username: 'velopert' },
        },
      },
      {
        id: 'sp-3',
        post: {
          id: 'demo-post-2',
          title: 'CodeMirror 6 에디터 이식기',
          url_slug: 'codemirror6-editor',
          user: { id: 'user-velopert', username: 'velopert' },
        },
      },
    ],
  },
  linked_posts: {
    previous: {
      id: 'demo-post-0',
      title: '마이그레이션을 시작하며',
      url_slug: 'start-migration',
      user: { id: 'user-velopert', username: 'velopert' },
    },
    next: {
      id: 'demo-post-2',
      title: 'CodeMirror 6 에디터 이식기',
      url_slug: 'codemirror6-editor',
      user: { id: 'user-velopert', username: 'velopert' },
    },
  },
  comments: [
    {
      id: 'comment-1',
      user: {
        id: 'user-reader',
        username: 'minjun',
        profile: {
          id: 'profile-minjun',
          thumbnail: null,
          display_name: '민준',
        },
      },
      text: 'SSR에서 TOC까지 뽑아 주는 구성이 깔끔하네요. 파이프라인 공유 감사합니다!',
      replies_count: 2,
      created_at: '2024-11-12T11:00:00.000Z',
      deleted: false,
      level: 0,
      replies: [
        {
          id: 'comment-1-1',
          user: {
            id: 'user-velopert',
            username: 'velopert',
            profile: {
              id: 'profile-velopert',
              thumbnail: null,
              display_name: 'velopert',
            },
          },
          text: 'rehype-slug와 sanitize-html 순서가 핵심이었습니다.',
          replies_count: 0,
          created_at: '2024-11-12T11:20:00.000Z',
          deleted: false,
          level: 1,
        },
        {
          id: 'comment-1-2',
          user: {
            id: 'user-reader',
            username: 'minjun',
            profile: {
              id: 'profile-minjun',
              thumbnail: null,
              display_name: '민준',
            },
          },
          text: 'KaTeX 화이트리스트도 같이 봐야겠네요.',
          replies_count: 0,
          created_at: '2024-11-12T11:32:00.000Z',
          deleted: false,
          level: 1,
        },
      ],
    },
    {
      id: 'comment-2',
      user: {
        id: 'user-sora',
        username: 'sora',
        profile: {
          id: 'profile-sora',
          thumbnail: null,
          display_name: '소라',
        },
      },
      text: '유튜브 임베드 문법이 그대로라서 기존 글 이전이 수월할 것 같아요.',
      replies_count: 0,
      created_at: '2024-11-12T15:40:00.000Z',
      deleted: false,
      level: 0,
    },
  ],
};
