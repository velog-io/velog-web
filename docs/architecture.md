[README](../README.md) / 아키텍처

# 아키텍처

## 페이지 요청은 어디로 가나

운영 빌드의 첫 진입점은 [server.ts](../server.ts)입니다. Vite 개발 서버에서는 이 요청 처리 순서를 그대로 실행하지 않으므로 게이트나 HTML 캐시를 바꿨다면 [빌드한 서버](development.md#테스트와-빌드)로 확인하세요.

```mermaid
flowchart TD
  Client["브라우저"] --> HTTP["Bun · srvx"]
  HTTP -->|상태 확인 · 정적 파일| Direct["직접 응답"]
  HTTP -->|일반 페이지| Gate{"Turnstile과 조회 제한"}
  Gate -->|확인 필요| Challenge["인증 또는 제한 응답"]
  Gate -->|통과| Format{"응답 형식"}
  Format -->|공개 글 Markdown| MD["Markdown 응답"]
  Format -->|HTML| Cache{"공유 캐시 사용 가능?"}
  Cache -->|적중| HTML["HTML 응답"]
  Cache -->|미스 또는 제외| SSR["TanStack Start SSR"]
  SSR --> Data["v3 API 또는 피드 캐시 API"]
  Data --> Render["React 화면 렌더링"]
  Render --> HTML
  Render -. 저장 가능한 응답만 .-> Redis[("Redis / Valkey")]
  Cache -. 조회 .-> Redis
```

[Turnstile](../src/server/turnstileGate.ts)과 [요청 제한](../src/server/rateLimit.ts)은 캐시 조회 전에 실행합니다. 인증 화면이 글 HTML로 저장되거나 캐시 적중으로 인증이 생략되는 것을 막습니다.
[공개 글의 Markdown 응답](../src/server/geoEndpoints.ts)은 `.md` 경로나 `Accept: text/markdown` 요청으로 선택합니다.

## 글 하나를 읽는 과정

아래는 HTML 캐시가 비어 있거나 해당 요청이 캐시 대상에서 제외된 경우입니다.

```mermaid
sequenceDiagram
  participant B as 브라우저
  participant R as 글 상세 라우트
  participant API as v3 GraphQL
  participant M as 본문 렌더러
  B->>R: GET /@username/slug
  R->>API: ReadPost 요청과 세션 정보
  API-->>R: 글, 작성자, 댓글, 시리즈
  alt 조회할 글이 없음
    R-->>B: 404
  else 글을 표시할 수 있음
    R->>M: 본문과 조회자 구분
    M-->>R: 정제된 HTML과 목차
    R-->>B: 메타데이터와 첫 화면
    Note over B: React가 이벤트와 화면 상태 연결
  end
```

### 세 가지 캐시의 차이

| 위치 | 저장하는 것 | 사용 조건 |
| --- | --- | --- |
| [Redis](../src/server/ssrCache.ts) | 페이지 전체 HTML | 익명 조회 중 조건을 만족한 응답만 공유합니다. 세션 쿠키, 인증 헤더, 개인 화면, `private`·`no-store` 응답은 제외합니다. |
| [서버 프로세스 메모리](../src/server/postBody.ts) | 공개 글의 변환된 본문과 목차 | API에서 글을 먼저 읽고 본문이 같은지 확인합니다. 작성자 본인, 비공개·임시 글, 조회자 확인 실패 시 재사용하지 않습니다. |
| [브라우저](../src/providers/AppProviders.tsx) | TanStack Query 조회 결과 | 화면에서 사용하는 쿼리 키별로 관리합니다. 서버의 HTML 캐시와 수명이 다릅니다. |

로컬에서 Redis를 연결하면 응답의 `X-Velog-SSR-Cache`를 살펴보세요. `HIT`는 저장된 HTML을 반환했고, `MISS`는 새로 렌더링했으며, `BYPASS`는 캐시를 건너뛰었다는 뜻입니다. `MISS` 응답도 스트림 전송이 끝나고 저장 조건을 충족해야 다음 요청에서 재사용됩니다.

## 글쓰기와 미리보기

```mermaid
flowchart TD
  Editor["CodeMirror 편집"] --> Queue["미리보기 대기열"]
  Queue --> Worker["Web Worker"]
  Worker --> Split{"긴 글이며 Wasm 사용 가능?"}
  Split -->|예| Diff["변경된 구간만 변환"]
  Split -->|아니요| Whole["전체 본문 변환"]
  Queue -. 워커 오류 .-> Whole
  Diff --> Pipeline["공통 Markdown 렌더러"]
  Whole --> Pipeline
  Pipeline --> Safe["허용 목록으로 HTML 정제"]
  Safe --> Preview["미리보기와 커서 위치 동기화"]
```

[대기열](../src/features/write/preview/queue.ts)은 새 입력이 들어오면 이전 작업 결과를 화면에 반영하지 않습니다.
[구간 분리기](../src/features/write/preview/render.ts)는 긴 글에서 이전 구간을 재사용하고, 제목 ID가 겹치면 전체 본문을 다시 변환합니다.
[공통 렌더러](../src/lib/markdown/renderMarkdown.ts)는 발행한 글과 미리보기 모두에 사용됩니다. 문법을 추가할 때 본문과 미리보기에서 같은 결과가 나오는지, 사용자가 입력한 HTML이 허용 범위를 벗어나지 않는지 함께 확인하세요.

[기술 스택](stack.md) · [로컬 개발](development.md) · [인프라](../infra/README.md)
