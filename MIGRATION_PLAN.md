# Velog Client → Modern SSR Migration Plan

> 기준 시점: 2026-12-20  
> 비교 대상: `velopert/velog-client` (`23d73f6`) vs `velog-io/velog` (`main` @ `63dcace`)  
> 전제 조건: **Vercel 미사용(자체 호스팅)**, **SSR 필수**, **기존 스펙 & 스타일 100% 동일 유지**, **Bun 선호**

---

## 1. 포팅 현황 매트릭스 (`velog-client` vs `velog-io/velog` main)

### 요약
- `velog-io/velog`(`apps/web`)는 Next.js 14.2.5(App Router, React 18.2, CSS Modules, TanStack Query v5, sangte)로 **홈(트렌딩/최신/피드), 검색, 유저 프로필 탭, 팔로우/팔로잉, 알림, 설정, 트렌딩 작가**가 포팅되어 있음.
- 그러나 벨로그의 핵심인 **포스트뷰(`/@:username/:urlSlug`)**는 현재 `return <div>postView</div>` 껍데기 상태(하위 컴포넌트 `PostHead`, `PostContent`, `PostToc` 등도 빈 div)이며, **에디터(`/write`)** 및 임시글/태그/읽기목록/시리즈 상세/통계/인증 페이지가 미포팅 상태.
- `velog-io/velog`의 `packages/markdown-editor`는 벨로그 포스트 에디터가 아니라 `apps/book-web`(Nextra 기반 문서 편집기)용 패키지.

### 상세 기능 비교표

| 영역 | 라우트 / 기능 | `velog-client` (v2) | `velog-io/velog` (`apps/web`, v3) | 상태 | 비고 |
|---|---|---|---|---|---|
| **홈 / 피드** | `/`, `/trending`, `/recent`, `/feed` | 구현 (v2 GraphQL) | `(list)/page.tsx`, `trending/[timeframe]`, `recent`, `feed` | **포팅 완료** | v3는 `/following` → `/feed` 전환, timeframe 라우트 분리 |
| **트렌딩 작가** | `/trending-writers` | 없음 | `trending-writers/page.tsx` | **v3 신규** | v3 전용 기능 |
| **검색** | `/search` | 구현 | `search/page.tsx` | **포팅 완료** | v3 `searchPosts` 사용 |
| **유저 프로필** | `/@:username`, `/posts`, `/series`, `/about` | 구현 | `[username]/(tab)/*` | **포팅 완료** | `velog-client` SSR에서 `/@:username` → `/@:username/posts` 리다이렉트 |
| **팔로우/팔로잉** | `/@:username/followers`, `/followings` | 일부(버튼) | `[username]/(follow)/*` | **포팅 완료** | v3 전용 목록 페이지 포함 |
| **알림** | `/notifications`, `/notifications/not-read` | 헤더 카운트만 | `notifications/*` | **포팅 완료** | v3에서 전면 구현 |
| **설정** | `/setting`, `/email-change` | 구현 | `setting/page.tsx`, `(email)/email-change/page.tsx` | **포팅 완료** | 테마/프로필/소셜/이메일/회원탈퇴 포함 |
| **포스트뷰** | `/@:username/:urlSlug` | **프로덕션 운영 중** (Koa SSR + Redis 캐시) | `[username]/[urlSlug]/page.tsx`에서 `<div>postView</div>`만 반환 | **미포팅 (스캐폴딩만)** | **최우선 핵심** (SEO/OG, 마크다운/Prism/KaTeX/임베드, TOC, 좋아요/공유, 시리즈, 이전/다음 글, 댓글/대댓글, 수정/삭제, 광고) |
| **에디터** | `/write`, `/write?id=...` | **프로덕션 운영 중** (CodeMirror 5 + 툴바 + 이미지 업로드 + 임시저장 + 출간 모달 + Turnstile) | 라우트 없음 (`packages/markdown-editor`는 `book-web`용) | **미포팅** | **최우선 핵심** |
| **임시글 목록** | `/saves` | 구현 | 없음 | **미포팅** | v2 `posts(temp_only: true)` |
| **태그 목록/상세** | `/tags`, `/tags/:tag` | 구현 | 없음 (유저 태그만 존재) | **미포팅** | v2 `tags`, `tag` |
| **읽기 목록** | `/lists/liked`, `/lists/read` | 구현 | 없음 | **미포팅** | v2 `readingList` |
| **시리즈 상세** | `/@:username/series/:urlSlug` | 구현 (순서 변경 DnD, 수정/삭제) | 없음 (목록 탭만 존재) | **미포팅** | v2 `series`, `editSeries`, `removeSeries` |
| **포스트 통계** | `/post-stats/:postId` | 구현 (조회수 그래프) | 없음 | **미포팅** | v2 `getStats` |
| **인증/가입/정책** | `/register`, `/email-login`, `/user-integrate`, `/policy/:type?`, `/success` | 구현 | 로그인 모달만 존재 (가입/이메일로그인/정책 페이지 없음) | **부분 구현** | OAuth 콜백 및 이메일 인증 플로우 유지 필요 |
| **SSR 인프라** | Koa SSR, Redis 캐시(`ssr:${url}`), rate limit, `/ads.txt`, 봇 차단(Turnstile gate) | 구현 (`src/server/*`) | Next.js App Router SSR | **부분 구현** | 자체 호스팅 커스텀 서버 어댑터로 이식 필요 |

---

## 2. 자체 호스팅 SSR 프레임워크 비교: React Router v7 vs TanStack Start

Vercel을 사용하지 않고 **자체 서버(Docker/EC2/K8s + Bun/Node)**에서 벨로그를 운영하는 환경에서는 Next.js보다 **Vite 기반 표준 Web Fetch SSR 프레임워크**가 훨씬 가볍고 제어력이 높음.

| 비교 항목 | **React Router v7 (Framework Mode, SSR)** | **TanStack Start (SSR)** |
|---|---|---|
| **안정성 / 성숙도** | 매우 높음 (Remix 계보, `7.18.8` 프로덕션 검증 완료) | 높음 (`1.170.x`, 빠른 발전 중이나 API·플러그인 변경 빈도 상대적으로 높음) |
| **자체 호스팅 & 커스텀 서버** | **최상** — 표준 `createRequestHandler`로 Bun/Node/Hono/Express/Koa에 10줄 내외로 직접 마운트 가능 | 우수 — Nitro/Vinxi 기반 어댑터 제공 (다만 커스텀 미들웨어 레이어가 한 겹 더 있음) |
| **기존 벨로그 SSR 인프라 이식** | Redis SSR HTML 캐싱(`ssr:${url}`), Rate Limit, Turnstile 봇 게이트, `/ads.txt`, `/@:username` 리다이렉트를 그대로 미들웨어/리소스 라우트로 이식 가능 | 가능하나 서버 엔트리 커스터마이징 시 Nitro 규칙 준수 필요 |
| **라우팅 & 타입 안전성** | `routes.ts` + `react-router typegen` 자동 생성 타입 (`Route.LoaderArgs`, `Route.ComponentProps`), 기존 `velog-client`(`react-router-dom` v5)와 개념 1:1 호환 | 파일 기반 + 100% 타입 세이프 search params/loader, TanStack Query와 궁합 최상 |
| **Vite + CSS Modules + React 19** | Vite 6/7 + React 19 + CSS Modules 기본 지원, 제로 설정 | Vite 8 + React 19 + CSS Modules 지원 |
| **SEO / Meta / HTTP Status** | 라우트별 `meta`, `headers`, `loader`에서 동기적 SSR 메타태그 및 301/404 상태코드 제어 완벽 | `head()` + `loader`로 메타태그/상태코드 제어 우수 |

### 최종 선택: **React Router v7 (Framework Mode, SSR) + Vite 6 + React 19 + Bun + TanStack Query v5 + CSS Modules**
- 자체 호스팅 환경에서 **가장 단순하고 예측 가능한 표준 서버 핸들러**를 제공하며, 기존 `velog-client`의 Koa SSR 미들웨어(Redis 캐싱, Turnstile 게이트, Rate Limit)를 1:1로 흡수하기 가장 좋음.
- 클라이언트 데이터 페칭/캐싱/무한스크롤/낙관적 업데이트에는 **TanStack Query v5**를 함께 사용하여 React Router의 서버 `loader`와 TanStack 생태계의 장점을 모두 취함.
- (추후 필요 시 `src/styles/*`, `src/lib/markdown/*`, `src/lib/graphql/*`, `src/features/*`는 프레임워크 비의존 구조로 설계해 TanStack Start로도 쉽게 포팅 가능)

---

## 3. 스타일 100% 동일성 보장 & 핵심 모듈 설계

1. **Zero-Runtime CSS Modules + 정확히 동일한 CSS 변수**:
   - `styled-components` 제거 → `src/styles/tokens.css`에 `velog-client/src/lib/styles/themes.ts`의 Light/Dark 45개 변수(`--bg-page1` ~ `--prism-line-number`)를 1hex 오차 없이 이식.
   - `src/styles/typography.css`(`Typography.tsx` 1:1 포팅) & `src/styles/prism.css`(`atom-one` 1:1 포팅)으로 본문/미리보기 픽셀 동일성 보장.
   - `root.tsx` `<head>` 인라인 스크립트로 SSR 다크모드 FOUC 방지.
2. **SSR 마크다운 파이프라인 (`src/lib/markdown/`)**:
   - `unified` + `remark-parse` + `remark-gfm` + `remark-breaks` + `remark-math` + 커스텀 `embedPlugin`(`!(youtube|twitter|codesandbox|codepen)[...]`) + `remark-rehype` + `rehype-raw` + `rehype-slug` + `rehype-katex` + `prismjs` 하이라이팅 + `rehype-stringify` + `sanitize-html`(KaTeX 화이트리스트).
   - 라우트 `loader`(서버)에서 HTML과 TOC(`headings`)를 미리 렌더링해 클라이언트로 내려주므로 SEO·초기 로딩·CLS 모두 최적화.
3. **에디터 (`/write`, CodeMirror 6)**:
   - 구버전 `codemirror@5.51`을 **CodeMirror 6**로 현대화하되, 기존 벨로그 에디터 UX(50/50 분할, 제목+64px 구분선+태그, H1~H4/B/I/S/인용/링크/이미지/코드블록 툴바, 단축키, 드래그&드롭/붙여넣기 이미지 업로드, 하단 고정 푸터, 슬라이드업 출간 모달)를 100% 재현.
   - CodeMirror는 클라이언트 전용 지연 초기화(`useEffect`/dynamic import)로 SSR 하이드레이션 충돌 방지.
4. **GraphQL v2/v3 브리지 (`src/lib/graphql/`)**:
   - SSR `loader`에서 요청 헤더의 `cookie`(`access_token`, `refresh_token`, `vl_clear`)를 그대로 포워딩.
   - `velog-server`(v2)와 `velog/apps/server`(v3) 엔드포인트를 분리 지원해 백엔드 변경 없이 점진적 전환 가능.

---

## 4. 단계별 마이그레이션 로드맵

1. **Milestone 1 (본 작업에서 구현)**:
   - React Router v7 (SSR) + Vite + React 19 + Bun 스캐폴딩
   - Velog 디자인 토큰(Light/Dark), 타이포그래피, Prism `atom-one`, 공통 Header/테마 토글, `/ads.txt` 리소스 라우트
   - SSR 마크다운 렌더링 파이프라인 + 임베드 + TOC + XSS 새니타이징 + 단위 테스트
   - **포스트뷰(`/@:username/:urlSlug`)** SSR 풀 구현 + `/demo/post` 단독 미리보기 라우트
   - **에디터(`/write`)** CodeMirror 6 풀 구현 (툴바, 태그, 실시간 미리보기, 임시저장, 출간 모달)
2. **Milestone 2 (미포팅 잔여 페이지)**:
   - `/saves`, `/tags`, `/tags/:tag`, `/lists/liked`, `/lists/read`, `/@:username/series/:urlSlug`, `/post-stats/:postId`
   - 인증(`/register`, `/email-login`, `/email-change`, 소셜 로그인 모달) & `/policy/:type?`
3. **Milestone 3 (`velog-io/velog` 기존 포팅 페이지 통합)**:
   - `velog/apps/web`의 홈(`/trending`, `/recent`, `/feed`), `/search`, `/@:username/*`, `/notifications`, `/setting`, `/trending-writers` CSS Modules 컴포넌트 통합.
4. **Milestone 4 (운영 전환 준비)**:
   - 커스텀 서버 엔트리(Bun/Node + Redis SSR 캐시 + Rate Limit + Turnstile 게이트), 시각적 회귀 테스트, 카나리 트래픽 전환.
