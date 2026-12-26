[README](../README.md) / 로컬 개발

# 로컬 개발

## 실행 모드

저장소 루트에서 `bun install --frozen-lockfile`을 한 번 실행합니다.
[환경 변수 예시](../.env.example)는 참고용입니다. 기본 실행에는 파일을 복사할 필요가 없습니다.

| 명령 | 기본 주소 | 용도 |
| --- | --- | --- |
| `bun run dev` | [localhost:3000](http://localhost:3000/) | Vite와 로컬 프록시를 함께 실행 |
| `bun run dev:live` | [localhost:3000](http://localhost:3000/) | 프록시를 명시적으로 켜는 기존 명령 |
| `bun run build` 후 `HOST=127.0.0.1 bun run start` | [127.0.0.1:3000](http://127.0.0.1:3000/demo/post) | 빌드된 앱으로 압축, 게이트, SSR 캐시 확인 |
| `bun run start:live` | [127.0.0.1:3100](http://127.0.0.1:3100/) | 프록시를 켜고 다시 빌드한 뒤 Bun 서버 실행 |

`server.ts`의 기본 바인딩 주소는 프록시를 끄면 `0.0.0.0`입니다. 개인 테스트는 위 예시처럼 루프백에 바인딩하세요. 프록시 모드로 만든 번들을 일반 모드로 되돌리려면 `bun run build`를 다시 실행합니다.

## 로컬 이메일 로그인

1. `bun run dev`를 실행하고 터미널의 **Local** 주소를 엽니다. 기본 포트가 사용 중이면 3001 등 다른 포트가 표시됩니다.
2. 상단 **로그인 → 이메일로 로그인**에서 본인의 Velog 계정 이메일을 입력하고 로그인 버튼을 누릅니다.
3. 받은 메일에서 **계속하기**를 바로 누르지 말고 링크 주소를 복사합니다.
4. 링크 앞의 `https://velog.io`를 **Local** 주소로 교체합니다. `/email-login?code=`부터 끝까지 그대로 두고 같은 브라우저에서 엽니다.

```text
https://velog.io/email-login?code=EXAMPLE_CODE
http://localhost:3000/email-login?code=EXAMPLE_CODE
```

로그인 후 홈을 새로고침해 프로필이 표시되는지 확인하세요. 메일에 `/register?code=…`가 왔다면 회원가입 링크입니다. 본인 계정의 이메일 주소를 다시 확인하세요.

- **코드가 만료됐거나 먼저 사용했다면** 새 이메일을 요청하세요. 링크와 코드는 비밀번호처럼 취급하고 이슈·채팅·스크린샷에 남기지 마세요.
- **로그인이 유지되지 않는다면** `localhost`와 `127.0.0.1`을 섞어 쓰지 않았는지, 직접 연결 변수나 `VELOG_LOCAL_PROXY=0`이 설정돼 있지 않은지 확인하세요. 이전 `.env.example`을 복사했다면 아래 네 가지 직접 연결 변수를 주석 처리하고 서버를 재시작하세요.
- 브라우저 쿠키는 같은 호스트의 다른 포트에서도 사용됩니다. 신뢰하는 코드에서만 계정으로 로그인하고, 다른 로컬 앱과 세션을 분리하려면 전용 브라우저 프로필을 사용하세요.

## API 연결

별도 서버가 없으면 기본 설정을 그대로 사용하세요. [로컬 프록시](../src/server/localProxy.ts)가 브라우저와 SSR 요청을 다음 서비스로 전달합니다.

| 로컬 경로 | 기본 대상 | 용도 | 대상 변경 변수 |
| --- | --- | --- | --- |
| `/proxy/v3` | `https://v3.velog.io` | GraphQL, 인증, 이미지 업로드 등 | `VELOG_PROXY_V3_TARGET` |
| `/proxy/cache` | `https://cache.velcdn.com` | 피드·카테고리 조회 | `VELOG_PROXY_CACHE_TARGET` |
| `/proxy/analytics/v1/views` | `https://analytics.velog.io` | 글 조회수 기록 | `VELOG_PROXY_ANALYTICS_TARGET` |

프록시가 로그인 응답의 세션 쿠키를 로컬 호스트에 맞춰 전달합니다. 피드 캐시에는 쿠키를 보내지 않습니다.
[통계 대시보드](../src/features/stats/dashboard.ts)는 `https://analytics.velog.io/dashboard`를 iframe으로 직접 엽니다. 로컬에서 발급받은 쿠키는 이 도메인에 전달되지 않아 별도 로그인이 필요할 수 있습니다.

[API 주소 선택 코드](../src/lib/api/client.ts)는 명시한 호스트, 로컬 프록시, 기본 운영 주소 순으로 선택합니다.
프록시를 유지한 채 대상을 바꾸려면 위 표의 변수를 `.env.local`에 설정하세요. 지정하지 않은 대상은 계속 운영 서비스를 사용합니다.

**프록시를 거치지 않고 직접 연결하려면** 아래 주소를 실제 테스트 서버 포트에 맞춰 `.env.local`에 넣고 개발 서버를 재시작합니다. 브라우저와 SSR의 주소를 함께 설정하세요.

```dotenv
API_V3_HOST=http://127.0.0.1:4000
VITE_API_V3_HOST=http://127.0.0.1:4000
API_CACHE_HOST=http://127.0.0.1:4001
VITE_API_CACHE_HOST=http://127.0.0.1:4001
```

프록시 자체를 끄려면 `VELOG_LOCAL_PROXY=0 bun run dev`를 사용합니다. 이때 직접 연결 주소를 생략하면 기본 운영 주소로 연결합니다.

| 설정 | 적용 시점과 주의점 |
| --- | --- |
| `VITE_*` | 클라이언트에 공개됩니다. 배포용 번들은 값 변경 후 다시 빌드합니다. |
| `API_*_HOST`, `SITE_URL`, `PORT`, `HOST` | SSR 서버를 시작할 때 읽습니다. |
| `REDIS_URL` 또는 `REDIS_HOST` | 선택 사항입니다. 없으면 Redis 기반 HTML 캐시를 건너뜁니다. |
| `TURNSTILE_GATE_MODE` | 로컬 기본값은 `off`입니다. 위젯과 국가 DB 설정은 [배포 가이드](../infra/README.md)를 참고하세요. |
| `GA_PROPERTY_ID`, `GA_CLIENT_EMAIL`, `GA_PRIVATE_KEY` | 본인 통계 조회용 서버 설정입니다. 일반 화면 개발에는 필요 없습니다. |

## 테스트와 빌드

```sh
bun run typecheck
bun test src/lib/markdown/renderMarkdown.test.ts
bun test
bun run build
HOST=127.0.0.1 PORT=3000 bun run start
```

다른 터미널에서 다음 두 요청을 확인합니다. 첫 요청은 `{"ok":true}`와 `Cache-Control: no-store`를, 둘째 요청은 데모 글 HTML을 반환합니다.

```sh
curl -i http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/demo/post -o /dev/null -w '%{http_code}\n'
```

- `/healthz`는 [Bun 서버](../server.ts)에서 처리합니다. Vite 개발 서버에서는 위 빌드 검증 절차를 사용하세요.
- [Redis 통합 테스트](../src/server/redis.integration.test.ts)는 PATH에서 `redis-server`를 찾으면 임시 인스턴스를 띄웁니다. 실행 파일이 없으면 이 테스트를 건너뜁니다.
- [미리보기 구간 분리기](../src/features/write/preview/sections.rs)를 수정할 때만 Rust와 `wasm32-unknown-unknown` 타깃이 필요합니다. `bun run build:preview-wasm`으로 저장소의 Wasm 파일을 갱신하고 `bun test src/features/write/preview`를 실행하세요.
