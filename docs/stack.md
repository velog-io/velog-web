[README](../README.md) / 기술 스택과 코드 구조

# 기술 스택과 코드 구조

화면 하나를 바꿀 때는 **경로 → 기능 → 데이터 호출** 순으로 따라가면 됩니다.
예를 들어 글 상세의 `/@username/slug`는 [라우트](../src/routes/$username/$urlSlug.tsx)에서 글을 조회하고,
[PostViewer](../src/features/post/PostViewer.tsx)가 본문, 댓글, 시리즈를 조합합니다.

## 계층별 기술

| 영역 | 주로 쓰는 도구 | 역할과 진입점 |
| --- | --- | --- |
| 실행과 빌드 | Bun, Vite 8, TypeScript 5 | [빌드 설정](../vite.config.ts)과 [운영 HTTP 서버](../server.ts)를 분리합니다. |
| 라우팅과 SSR | React 19, TanStack Start, TanStack Router | [라우터](../src/router.tsx)가 파일 경로를 연결하고 [루트](../src/routes/__root.tsx)가 문서, 테마 초기화, 세션 조회를 담당합니다. |
| 화면 상태 | TanStack Query 5, React Context | [AppProviders](../src/providers/AppProviders.tsx)가 브라우저의 조회 캐시와 로그인 사용자, 테마를 제공합니다. |
| API | Fetch, GraphQL, REST | [v3 클라이언트](../src/lib/api/client.ts)가 호스트와 요청을 처리합니다. [GraphQL](../src/lib/graphql/client.ts)은 응답 오류까지, [캐시 API](../src/lib/api/cachedApi.ts)는 피드 목록과 카테고리 조회를 담당합니다. |
| UI | CSS Modules, CSS 변수, Lucide, TanStack Virtual | [공통 스타일](../src/styles)과 기능별 `*.module.css`를 조합합니다. 긴 목록은 화면에 가까운 항목부터 렌더링합니다. |
| 편집 | CodeMirror 6, Web Worker, Rust/Wasm | [에디터](../src/features/write/CodeMirrorEditor.tsx)가 편집을, [미리보기](../src/features/write/preview)가 구간 분리와 렌더링을 맡습니다. |
| 본문 | unified, remark, rehype, Prism, KaTeX, sanitize-html | [공통 렌더러](../src/lib/markdown/renderMarkdown.ts)가 코드와 수식을 변환하고 허용한 HTML만 남깁니다. |
| 서버와 운영 | srvx, Redis/Valkey, Turnstile, GeoIP | [서버 모듈](../src/server)이 요청 검사, HTML 캐시, 통계, 압축을 처리합니다. [Terraform](../infra/terraform)이 AWS 리소스를 정의합니다. |
| 검증 | Bun Test, TypeScript, GitHub Actions | [CI](../.github/workflows/ci.yml)에서 앱의 타입·테스트·빌드·서버 기동과 Terraform 검사를 수행합니다. |

설치 범위는 [package.json](../package.json), 실제 해석된 버전은 [bun.lock](../bun.lock)에 있습니다.
KaTeX는 직접 의존성과 Markdown 플러그인의 간접 의존성을 `overrides`로 맞춥니다.
업데이트할 때 두 버전을 함께 바꾸고 수식·미리보기 테스트와 `bun audit`을 확인하세요.

## 어디를 수정할까

| 작업 | 먼저 열 파일 | 함께 확인할 곳 |
| --- | --- | --- |
| 홈 피드와 카테고리 | [홈 라우트](../src/routes/index.tsx) | [홈 화면](../src/features/home/HomeFeedView.tsx), [카테고리](../src/features/home/categories.ts) |
| 글 상세와 공유 카드 | [글 상세 라우트](../src/routes/$username/$urlSlug.tsx) | [조회 필드](../src/lib/graphql/post.ts), [메타데이터](../src/features/post/postMeta.ts) |
| 새 Markdown 문법 | [변환 순서](../src/lib/markdown/renderMarkdown.ts) | [본문 테스트](../src/lib/markdown/renderMarkdown.test.ts), [미리보기 동등성](../src/features/write/preview/render.test.ts) |
| 로그인과 쿠키 갱신 | [인증 API](../src/lib/api/auth.ts) | [세션 쿠키](../src/lib/api/sessionCookies.ts), [SSR 사용자](../src/server/requestViewer.ts) |
| 개인 통계 | [통계 라우트](../src/routes/api/stats.ts) | [접근 확인과 응답](../src/server/stats.ts), [서버용 분석 클라이언트](../src/server/analytics.ts) |
| 새 페이지와 공통 UI | [라우트 디렉터리](../src/routes) | [기능별 화면](../src/features), [공통 컴포넌트](../src/components/common), [디자인 토큰](../src/styles/tokens.css) |

`@/`는 [tsconfig.json](../tsconfig.json)에서 `src/`로 연결됩니다. 라우트 파일의 `$username`과 `$urlSlug`는 URL 매개변수입니다. 생성된 `routeTree.gen.ts`는 직접 편집하지 않습니다.

[로컬 개발](development.md) · [요청과 편집기 흐름](architecture.md)
