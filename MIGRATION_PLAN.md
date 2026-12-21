# Velog Client → Modern SSR Migration Plan

> 기준 시점: 2026-12-20  
> 비교 대상: `velopert/velog-client` (`23d73f6`) vs `velog-io/velog` (`main` @ `63dcace`)  
> 전제 조건: **Vercel 미사용(자체 호스팅)**, **SSR 필수**, **기존 스펙 & 스타일 100% 동일 유지**, **Bun 선호**, **TanStack Start 채택**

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
| **유저 프로필** | `/@:username`, `/posts`, `/series`, `/about` | 구현 | `[username]/(tab)/*` | **포팅 완료** | `velog-client` SSR에서 `/@:username` → `/@:username/posts` 302 리다이렉트 |
| **팔로우/팔로잉** | `/@:username/followers`, `/followings` | 일부(버튼) | `[username]/(follow)/*` | **포팅 완료** | v3 전용 목록 페이지 포함 |
| **알림** | `/notifications`, `/notifications/not-read` | 헤더 카운트만 | `notifications/*` | **포팅 완료** | v3에서 전면 구현 |
| **설정** | `/setting`, `/email-change` | 구현 | `setting/page.tsx`, `(email)/email-change/page.tsx` | **포팅 완료** | 테마/프로필/소셜/이메일/회원탈퇴 포함 |
| **포스트뷰** | `/@:username/:urlSlug` | **프로덕션 운영 중** (Koa SSR + Redis 캐시) | `[username]/[urlSlug]/page.tsx`에서 `<div>postView</div>`만 반환 | **미포팅 (스캐폴딩만)** | **최우선 핵심** (SEO/OG, 마크다운/Prism/KaTeX/임베드, TOC, 좋아요/공유, 시리즈, 이전/다음 글, 댓글/대댓글, 수정/삭제, 광고) |
| **에디터** | `/write`, `/write?id=...` | **프로덕션 운영 중** (CodeMirror 5 + 툴바 + 이미지 업로드 + 임시저장 + 출간 모달 + Turnstile) | 라우트 없음 (`packages/markdown-editor`는 `book-web`용) | **미포팅** | **최우선 핵심** |
| **임시글 목록** | `/saves` | 구현 | 없음 | **미포팅** | v2 `posts(temp_only: true)` |
| **태그 목록/상세** | `/tags`, `/tags/:tag` | 구현 | 없음 (유저 태그만 존재) | **미포팅** | v2 `tags`, `tag` |
| **읽기 목록** | `/lists/liked`, `/lists/read` | 구현 | 없음 | **미포팅** | v2 `readingList` |
| **시리즈 상세** | `/@:username/series/:urlSlug` | 구현 (순서 변경 DnD, 수정/삭제) | 없음 (목록 탭만 존재) | **미포팅** | v2 `series`, `editSeries`, `removeSeries` |
| **내 통계** | `/stats`, `/post-stats/:postId` | 계정 및 포스트 통계 | 없음 | 구현 | 자체 `/api/stats`, GA4 |
| **인증/가입/정책** | `/register`, `/email-login`, `/user-integrate`, `/policy/:type?`, `/success` | 구현 | 로그인 모달만 존재 (가입/이메일로그인/정책 페이지 없음) | **부분 구현** | OAuth 콜백 및 이메일 인증 플로우 유지 필요 |
| **SSR 인프라** | Koa SSR, Redis 캐시(`ssr:${url}`), rate limit, `/ads.txt`, 봇 차단(Turnstile gate) | 구현 (`src/server/*`) | Next.js App Router SSR | **부분 구현** | 자체 호스팅 `server.ts`(`srvx`) 미들웨어로 이식 |

---

## 2. 채택 아키텍처: **TanStack Start (SSR) + Vite 8 + React 19 + Bun + TanStack Query v5**

Vercel에 종속되지 않고 자체 서버(Docker/EC2/K8s + Bun/Node)에서 풀 SSR을 운영하기 위해 **TanStack Start**를 채택.

### 핵심 스택 버전 (`velog-web`)
- **Framework**: `@tanstack/react-start@1.170.1` + `@tanstack/react-router@1.171.0`
- **Build**: `vite@8.4.4` + `@vitejs/plugin-react@6.3.1` + `vite-tsconfig-paths@6.1.1`
- **Runtime / Package Manager**: **Bun 1.4.4** (Node 20+ 호환)
- **Production Self-Hosted Server**: `srvx@1.0.11` (`server.ts`, Bun `Bun.serve` / Node `http.createServer` 자동 어댑터)
- **Data / State**: `@tanstack/react-query@5.x` + TanStack Start `createServerFn`
- **Styling**: **Zero-runtime CSS Modules + CSS Custom Properties** (100% `velog-client` 동일 토큰)

### 자체 호스팅 실행 & 미들웨어 결합 방식 (`server.ts`)
- `bun run build`(`vite build`)가 `dist/client/`(정적 에셋)와 `dist/server/server.js`(표준 Web Fetch `{ fetch(request): Promise<Response> }` SSR 핸들러)를 생성.
- `server.ts`(`bun run start`)가 `dist/client/` 정적 에셋(`/assets/*` immutable 캐싱)을 먼저 서빙하고, 나머지 모든 요청을 `ssrHandler.fetch(request)`로 전달.
- **기존 `velog-client` 인프라 이식 지점**: `server.ts`의 `handleRequest`가 다음 순서로 처리한다. Turnstile은 Redis SSR 캐시보다 앞에 두어 챌린지 HTML이 포스트 캐시로 저장되거나 재사용되지 않게 한다.
  1. 잘못된 URL 디코드 (`400`)
  2. `/healthz` (`200` `{ ok: true }`), `/ads.txt`
  3. 정적 파일 (`dist/client`, `public`)
  4. 로컬 API 프록시 (`/proxy/*`는 `VELOG_LOCAL_PROXY=1`일 때만, 아니면 `404`)
  5. Turnstile 봇 게이트 (`vl_clear` 쿠키, `POST /__challenge/verify`)
  6. Rate Limit (`429`, `X-RateLimit-*`)
  7. Redis SSR HTML 캐시 (비로그인 `GET`/`HEAD` HTML, 키 `velog-web:${namespace}:ssr:v1:${pathname}${search}`, `X-Velog-Cache`)
  8. TanStack Start SSR (`ssrHandler.fetch`)
- 리소스/리다이렉트 라우트(`/ads.txt`, `/@:username` → 302 `/@:username/posts`)는 TanStack Start 파일 라우트의 `server.handlers.GET`으로 깔끔하게 처리.

### 로컬 프로덕션 API 프록시

`VELOG_LOCAL_PROXY=1`(클라이언트 번들은 빌드 시 `VITE_VELOG_LOCAL_PROXY=1`)이면 SSR은 `http://127.0.0.1:${PORT:-3100}/proxy/...`, 브라우저는 같은 출처 `/proxy/...`를 쓴다. `server.ts`와 Vite dev 미들웨어(`vite.config.ts`)가 경로·쿼리·메서드·헤더·쿠키를 유지하고 `Origin`/`Referer`를 `https://velog.io`로 맞춘 뒤 업스트림으로 전달한다.

| 경로 | 기본 업스트림 | 오버라이드 |
|---|---|---|
| `/proxy/v2/*` | `https://v2.velog.io` | `VELOG_PROXY_V2_TARGET` |
| `/proxy/v3/*` | `https://v3.velog.io` | `VELOG_PROXY_V3_TARGET` |
| `/proxy/cache/*` | `https://cache.velcdn.com` | `VELOG_PROXY_CACHE_TARGET` |

호스트 기본값과 오버라이드: `API_V2_HOST` / `VITE_API_V2_HOST`, `API_V3_HOST` / `VITE_API_V3_HOST`, `API_CACHE_HOST` / `VITE_API_CACHE_HOST`(캐시 기본값 `https://cache.velcdn.com`, 프로덕션 번들의 `cachedApiHost`). 명시적 호스트가 있으면 프록시 모드보다 우선한다. 트렌딩 홈(`/`, `/trending/$timeframe`)과 클라이언트 "더 보기"는 `GET /api/trending-posts?timeframe&limit&offset`를 먼저 호출하고, 실패하거나 빈 배열이면 v3 GraphQL `trendingPosts`로 폴백한다. `bun run dev:live` / `bun run start:live`가 이 모드로 실행된다.

---

## 3. 스타일 100% 동일성 보장 & 핵심 모듈 설계

1. **Zero-Runtime CSS Modules + 정확히 동일한 CSS 변수**:
   - `styled-components` 제거 → `src/styles/tokens.css`에 `velog-client/src/lib/styles/themes.ts`의 Light/Dark 45개 변수(`--bg-page1` ~ `--prism-line-number`)를 1hex 오차 없이 이식.
   - `src/styles/typography.css`(`Typography.tsx` 1:1 포팅) & `src/styles/prism.css`(`atom-one` 1:1 포팅)을 `__root.tsx` `head.links`(`?url`)로 SSR 첫 응답부터 주입.
   - `__root.tsx` `<head>` 인라인 스크립트로 SSR 다크모드 FOUC 방지.
2. **SSR 마크다운 파이프라인 (`src/lib/markdown/`)**:
   - `unified` + `remark-parse` + `remark-gfm` + `remark-breaks` + `remark-math` + 커스텀 `embedPlugin`(`!(youtube|twitter|codesandbox|codepen)[...]`) + `remark-rehype` + `rehype-raw` + `rehype-slug` + `rehype-katex` + `prismjs` 하이라이팅 + `rehype-stringify` + `sanitize-html`(KaTeX 화이트리스트).
   - `createServerFn`(`loader`)에서 서버사이드로 HTML + TOC(`headings`)를 미리 렌더링하고 `head()`에서 SEO/OG/Twitter/Canonical 메타태그를 SSR 응답에 포함.
3. **에디터 (`/write`, CodeMirror 6)**:
   - 구버전 `codemirror@5.51`을 **CodeMirror 6**로 현대화하되 기존 벨로그 에디터 UX(50/50 분할, 제목+64px 구분선+태그, H1~H4/B/I/S/인용/링크/이미지/코드블록 툴바, 단축키, 드래그&드롭/붙여넣기 이미지 업로드, 하단 고정 푸터, 슬라이드업 출간 모달)를 100% 재현.
   - CodeMirror는 클라이언트 마운트 이후에만 초기화하여 SSR 하이드레이션 충돌 방지.
4. **GraphQL v2/v3 브리지 (`src/lib/graphql/`)**:
   - SSR `createServerFn`에서 `getRequestHeader('cookie')`(`access_token`, `refresh_token`, `vl_clear`)를 포워딩.
   - `velog-server`(v2)와 `velog/apps/server`(v3) 엔드포인트 분리 지원.

---

## 4. 단계별 마이그레이션 로드맵

1. **Milestone 1 (완료)**:
   - TanStack Start (SSR) + Vite 8 + React 19 + Bun + `srvx` 자체 호스팅 서버 스캐폴딩
   - Velog 디자인 토큰(Light/Dark), 타이포그래피, Prism `atom-one`, 공통 Header/테마 토글, `/ads.txt`, `/@:username` 302 리다이렉트
   - SSR 마크다운 렌더링 파이프라인 + 임베드 + TOC + XSS 새니타이징 + 단위 테스트(35/35)
   - **포스트뷰(`/@:username/:urlSlug`)** SSR 풀 구현 + `/demo/post` 단독 미리보기
   - **에디터(`/write`)** CodeMirror 6 풀 구현 (툴바, 태그, 실시간 미리보기, 임시저장, 출간 모달)
2. **Milestone 2 (완료 — 미포팅 잔여 페이지 전체)**:
   - `/saves`, `/tags`, `/tags/$tag`, `/lists/liked`, `/lists/read`, `/@:username/series/:urlSlug`, `/post-stats/$postId`
   - 인증(`/register`, `/email-login`, `/email-change`, 소셜 로그인 모달) & `/policy/$type`
3. **Milestone 3 (완료 — `velog-io/velog` 기존 포팅 페이지 전체 통합, 단일 앱 완성)**:
   - `velog/apps/web`의 홈(`/trending`, `/recent`, `/feed`), `/search`, `/@:username/*`, `/notifications`, `/setting`, `/trending-writers` CSS Modules 컴포넌트 통합.
4. **Milestone 4 (완료 — Redis SSR HTML 캐시, Rate Limit, Turnstile 봇 게이트)**:
   - `src/server/redisClient.ts`는 `REDIS_URL` 또는 `REDIS_HOST`가 없으면 연결하지 않는다. 자동 재연결과 오프라인 큐를 끄고 대기 작업을 최대 128개로 제한한다. 800ms 타임아웃이나 연결 오류 시 클라이언트를 폐기하고 5초간 연결을 중단한다. 이미 전송된 명령은 실행될 수 있어 재시도하지 않는다.
   - `src/server/ssrCache.ts`는 Redis 설정 시 기본 활성화한다. 비로그인 GET으로 받은 200 HTML과 재사용 가능한 헤더를 스트리밍 완료 시 비동기로 저장한다. HEAD는 조회만 한다. 직렬화 후 1 MiB를 넘는 응답, 중단된 스트림, 세션 쿠키, 비공개 경로, Set-Cookie, 요청별 헤더, Accept-Encoding 이외의 Vary, private/no-store/no-cache는 제외한다. TTL은 `SSR_CACHE_TTL_SECONDS`(기본 60초), max-age, s-maxage 중 최솟값으로 제한하며 0이면 저장하지 않는다.
   - 캐시 키는 `velog-web:${namespace}:ssr:v1:${pathname}${normalizedSearch}`이다. `SSR_CACHE_NAMESPACE`는 기본적으로 `NODE_ENV` 또는 `development`이며, 빌드별 정적 파일이 다르면 환경과 배포 ID를 함께 지정한다. 같은 이름의 쿼리 값 순서는 유지한다. 응답 헤더는 `X-Velog-Cache`로 HIT, MISS, BYPASS를 구분한다.
   - `src/server/rateLimit.ts`는 기본 off다. Redis의 EVAL로 INCR, TTL, 필요 시 EXPIRE를 원자적으로 실행한다. Redis 미설정 시에만 프로세스별 메모리 카운터를 쓴다. 설정된 Redis의 장애 및 복구 대기 중에는 제한 헤더 없이 통과시킨다. 한도 초과 시 429와 Retry-After를 반환한다.
   - `RATE_LIMIT_TRUSTED_HOPS`, `TURNSTILE_GATE_TRUSTED_HOPS`는 각각 X-Forwarded-For의 오른쪽 N번째 주소를 선택한다(기본 1). 주소가 없거나 유효하지 않으면 srvx의 연결 주소를 사용하고, 둘 다 없으면 요청 제한을 건너뛴다. 직접 연결 환경에서는 두 설정 모두 0으로 지정한다.
   - `src/server/turnstileGate.ts`는 모든 웹 페이지와 `/graphql`에서 캐시보다 먼저 실행한다. IP로 확인한 Google 크롤러는 인증을 면제한다. 로컬 기본값은 `off`이며 ECS에서는 첫 배포부터 `enforce`로 실행한다. 기본 대상은 SG,CN,VN,ID,TH이다. `POST /__challenge/verify`로 검증 후 기존 서비스와 호환되는 vl_clear 쿠키를 발급한다. 페이지뷰 인증은 서버 런타임의 `TURNSTILE_GATE_SITE_KEY`와 `TURNSTILE_GATE_SECRET_KEY`만 사용한다. 글쓰기용 `VITE_TURNSTILE_SITE_KEY`와 쿠키 서명용 `TURNSTILE_GATE_SECRET`은 위젯 키 교체 시에도 유지한다.
   - 클라이언트 IP로 MaxMind GeoLite2 Country 로컬 DB를 조회한다. 요청의 국가 헤더는 무시하고 국가 미상은 `*` 설정에서만 인증 대상에 포함한다. 첫 배포 전에 [SSM 등록과 DB 설정](HANDOFF.md#first-ecs-gate)을 완료한다.
   - Google 공식 크롤러 IP는 국가 검사와 요청 한도에서 항상 제외한다. RATE_LIMIT_ENABLED와 Turnstile enforce를 함께 사용하면 모든 국가에서 한도 초과 시 429 인증 화면을 반환하고 인증 쿠키가 유효하면 통과시킨다. Google의 common-crawlers 및 user-triggered-fetchers-google CIDR 목록을 HTTPS로 받아 각각 1시간 캐시한다. 갱신 실패 시 마지막 성공 시점부터 최대 24시간까지 해당 목록을 쓰며 1분 후 다시 조회한다. 유효한 목록이 없으면 예외를 허용하지 않는다. User-Agent만으로 통과시키지 않는다.
   - 서버 테스트는 `bun test src/server`로 실행한다. redis-server가 PATH에 있으면 임시 로컬 Redis로 동시 증가, 만료 복구, 윈도 경계도 검증한다.
   - 시각적 회귀 테스트와 카나리 트래픽 전환은 운영 배포 단계에서 진행.
