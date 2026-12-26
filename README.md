# velog-web

[Velog](https://velog.io)의 웹 클라이언트와 서버 사이드 렌더링(SSR) 서버입니다.
피드 탐색, 글 읽기, Markdown 편집과 미리보기, 댓글, 개인 블로그와 통계 화면을 제공합니다.
글과 계정 데이터를 관리하는 v3 API는 별도 서비스입니다.

**React 19 · TypeScript · TanStack Start · Vite 8 · Bun**

## 첫 화면 띄우기

CI와 Docker는 Bun 1.4.4를 사용합니다. 로컬에서는 Node.js 22.12 이상과 Bun을 준비하세요.

```sh
bun install --frozen-lockfile
bun run dev
```

[홈](http://localhost:3000/)을 열면 별도 백엔드나 `.env` 없이 실제 피드를 볼 수 있습니다.
개발 서버가 `v3.velog.io`(GraphQL·REST), `cache.velcdn.com`(피드), `analytics.velog.io`(조회수)로 요청을 전달합니다.
[데모 글](http://localhost:3000/demo/post)은 저장소에 포함된 본문으로 수식, 코드 강조, 목차를 보여줍니다.

**[로컬 이메일 로그인](docs/development.md#로컬-이메일-로그인)**은 메일의 링크를 복사한 뒤 `https://velog.io`만 `http://localhost:3000`으로 바꿔서 열면 됩니다. 포트는 터미널에 표시된 값을 사용하세요.

> 기본 연결 대상은 **운영 서비스**입니다. 조회수가 집계될 수 있고 로그인 후 발행·수정·삭제하면 실제 데이터가 바뀝니다. [테스트 API 연결 방법](docs/development.md#api-연결)을 참고하세요.

## 문서

| 하려는 일 | 읽을 문서 |
| --- | --- |
| 개발 서버 실행, 환경 변수 설정, 테스트 | [로컬 개발](docs/development.md) |
| 라이브러리의 역할과 수정할 파일 찾기 | [기술 스택과 코드 구조](docs/stack.md) |
| 글 요청, 캐시, 편집기 미리보기 추적 | [아키텍처와 흐름도](docs/architecture.md) |
| 컨테이너 빌드와 AWS 배포 | [인프라 가이드](infra/README.md) |
| 보안 문제 제보, 공개 전 점검 | [보안 정책](SECURITY.md) · [공개 체크리스트](docs/release-security.md) |

## 변경 사항 확인

```sh
bun run typecheck
bun test
bun run build
```

기능을 변경할 때는 해당 모듈 옆의 테스트를 함께 갱신하세요.
라우트를 추가하면 개발 서버나 빌드가 `src/routeTree.gen.ts`를 갱신합니다.

## 라이선스

이 프로젝트의 코드는 [MIT 라이선스](LICENSE)를 따릅니다.
[MaxMind 테스트 데이터](test/fixtures/maxmind/README.md)는 별도의 Apache-2.0 라이선스를 따릅니다.
