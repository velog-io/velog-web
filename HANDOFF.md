# velog-web 인수인계 · 맥북에서 첫 ECS 배포까지

## 1. 프로젝트 현재 상태

**2026-12-21 KST 서울 리전 첫 ECS 배포 완료.** [카나리](https://canary.velog.io/)만 신규 ALB에 연결했다. 기존 운영 리소스와 기존 DNS 레코드는 변경하지 않았다. GitHub Actions OIDC와 필수 변수 설정을 완료했다. 다음 `main` 푸시는 카나리에 실제 배포를 시도한다. [배포 검증 및 남은 작업](#first-ecs-gate)
현재 `main`은 `velog-io/velog-web`의 `origin/main`을 추적한다. 작업 사본에서 아래부터 확인한다.
```sh
git status -sb
git remote -v
git log -1 --oneline
```

- Bun + TanStack Start SSR. `server.ts`가 srvx로 빌드 결과와 정적 파일을 서빙한다. 스타일은 CSS Modules.
- Redis로 익명 SSR HTML과 요청 제한 카운터를 공유한다. 요청 제한은 기본 꺼짐이다. Turnstile은 로컬 기본 `off`, Terraform으로 생성하는 ECS는 첫 태스크부터 `enforce`다.
- GEO는 JSON-LD, canonical, `/robots.txt`, `/llms.txt`, 공개 글 Markdown까지 지원한다.
- Lighthouse 최적화로 Brotli/gzip, KaTeX CSS 분리, LCP 썸네일 우선 로딩, 이미지 크기 예약(CLS 0 목표)을 적용했다.
- Terraform으로 ECS Fargate ARM64 온디맨드 2~10개, ALB, ECR, 선택형 Redis를 구성한다.
  첫 배포는 이 Mac에서 `AWS_PROFILE=velog`로 진행했다. 카나리 검증 후 GitHub Actions용 AWS OIDC 역할을 생성했다. [인프라 상세](infra/README.md)

최근 주요 커밋

| 커밋 | 변경 |
|---|---|
| `47d2002` | Redis 3개 모드와 ECS `REDIS_URL` 연결 |
| `fe1d7da` | 온디맨드 전용으로 전환, 기존 서브넷 읽기 전용 유지 |
| `4889a71` | CPU·메모리·ALB 요청량 기반 자동 확장 |
| `1bfe591` | CI와 OIDC 기반 ECS 배포 추가 |
| `db29298` | 독립 Fargate 인프라와 배포 가이드 추가 |
| `f73af61` | `/healthz`, 정상 종료 처리, 운영 Dockerfile 추가 |
| `1217fc2` | LCP 이미지 우선순위와 CLS 개선 |
| `46721fc` | KaTeX CSS 분리와 데모 글 지연 로딩 |
| `b2bb324` | Brotli/gzip 압축과 SSR 캐시 호환 처리 |

## 2. 맥북 로컬 테스트

저장소 루트에서 시작한다. Bun은 CI·Docker와 같은 1.4.4 권장. 실 API를 쓰므로 글 발행이나 설정 저장은 피한다.
```sh
bun --version
bun install
bun run typecheck
bun test
bun run build
```

### 실 API 프록시로 운영 서버 실행

브라우저까지 프록시를 쓰려면 빌드 플래그도 켠다. `.env.example`을 그대로 복사하면
`API_*_HOST`와 `VITE_API_*_HOST`가 프록시보다 우선하니 두 종류 모두 주석 처리한다.
```sh
VITE_VELOG_LOCAL_PROXY=1 bun run build
VELOG_LOCAL_PROXY=1 PORT=3000 bun run server.ts
```

한 번에 하려면 `bun run start:live`를 쓴다. 이 스크립트는 다시 빌드하고 **3100**에서 뜬다.
아래 예시는 3000 기준이다. 맥에서 ARM 이미지 빌드만 확인하려면 다음을 실행한다.
```sh
docker buildx build --platform linux/arm64 --load -t velog-web:local .
```

### 다른 터미널에서 응답 확인
```sh
base=http://127.0.0.1:3000
post=/@velopert/react-router-v6-tutorial
curl -i "$base/"
curl -i "$base$post"
curl -i "$base/write"
curl -i "$base/setting"
curl -i "$base/robots.txt"
curl -i "$base/llms.txt"
curl -i "$base$post.md"
curl -i -H 'Accept: text/markdown' "$base$post"
curl -i "$base/healthz"
```

| 경로 | 정상 응답과 확인할 점 |
|---|---|
| 홈·공개 글 | 200 `text/html`. 피드와 본문까지 확인한다. 글이 없으면 404 |
| `/write`, `/setting` | 익명도 200 `text/html` 예상. SSR 캐시는 `BYPASS` |
| `/robots.txt`, `/llms.txt` | 각각 200 `text/plain`, 200 `text/markdown` |
| 글 `.md` 또는 Markdown Accept | 200 `text/markdown`, `Vary: Accept`. 미공개·없는 글은 404, 조회 예외는 502 |
| `/healthz` | 200 `application/json`, `{"ok":true}`, `Cache-Control: no-store`. API·Redis 상태는 따로 확인 |

### 선택 사항 · Redis 캐시 확인

기존 서버를 Ctrl+C로 종료한다. Redis는 아래 둘 중 하나만 실행한다.
```sh
brew install redis && brew services start redis
# 또는 Docker
docker run --rm -d --name velog-web-redis -p 127.0.0.1:6379:6379 redis
```
```sh
REDIS_URL=redis://127.0.0.1:6379 VELOG_LOCAL_PROXY=1 PORT=3000 bun run server.ts
```

다른 터미널에서 쿠키 없이 같은 GET을 두 번 끝까지 받는다.
```sh
for n in 1 2; do
  curl -sS -D - -o /dev/null http://127.0.0.1:3000/
  sleep 1
done
redis-cli --scan --pattern 'velog-web:*:ssr:v1:*'
# Docker로 띄웠다면
docker exec velog-web-redis redis-cli --scan --pattern 'velog-web:*:ssr:v1:*'
```

빈 캐시라면 `X-Velog-Cache`와 `X-Velog-SSR-Cache`가 **MISS → HIT**, HIT에는 `Age`도 붙는다.
기본 TTL은 60초다. 계속 MISS면 서버 로그, 응답 헤더, 직렬화 후 1 MiB 제한을 본다.
Redis 미설정·로그인 쿠키·Authorization은 BYPASS다. Markdown은 HTML 캐시를 거치지 않는다.

## 3. 로컬 Codex CLI 실행과 복붙용 프롬프트

저장소 루트에서 `codex`를 실행하고 아래 요청을 **한 단계씩** 붙여 넣는다.
첫 배포에는 AWS CLI, Terraform 1.10+, Docker Buildx가 필요하다. GitHub CLI(`gh`)와 GitHub 로그인은 ④에서 사용한다.

### ① 로컬 빌드·테스트·브라우저 스모크

```text
HANDOFF.md 2절대로 설치, 타입체크, 테스트, 운영 빌드 후 실 API 프록시로 서버를 띄워 줘.
curl로 전체 경로와 Markdown 협상을 확인하고 로컬 Redis가 있으면 MISS → HIT도 확인해 줘.
브라우저에서 홈 → 글 상세 이동과 새로고침, 글쓰기·설정 진입을 확인해 줘.
이미지 밀림, 콘솔 오류, 실패한 네트워크 요청과 실제 확인 못 한 항목을 구분해 보고해 줘.
실제 발행·저장, 코드 수정, 커밋, AWS 작업은 하지 마.
```

### ② 기존 AWS 조회와 로컬 설정 초안

- [x] Git에서 제외한 `infra/terraform/terraform.tfvars`에 기존 서울 VPC와 2a·2c의 퍼블릭 서브넷 두 개를 반영했다. ALB와 ECS가 같은 두 서브넷을 사용하며 `assign_public_ip = true`다. 첫 배포 때는 DNS 생성을 끄고 이후 카나리에만 활성화했다.
- [x] 첫 연결 도메인은 `canary.velog.io`다. 첫 ECS 배포 후 이 이름의 A 별칭만 추가했다. 서울 리전에서 `velog.io`와 `*.velog.io`를 함께 포함하는 발급 완료 인증서를 확인했다.
- [x] 서울 리전의 기존 `velog.io` 및 `*.velog.io` 인증서 ARN을 로컬 `terraform.tfvars`의 `acm_certificate_arn`에 설정했다. 신규 ALB의 HTTPS 443 리스너에서 해당 인증서 연결과 TLS 응답을 확인했다. 기존 인증서 및 리스너 변경은 없다.
- [x] 첫 수동 배포 시에는 `enable_github_oidc = false`였다. ④에서 활성화했으므로 현재 로컬 설정은 `true`다.
- [x] GitHub API에서 `use_immutable_subject=true`와 저장소 ID를 확인했다. [GitHub의 AWS OIDC 문서](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)에 맞춰 Terraform의 `sub`를 `repo:velog-io@135806563/velog-web@1504262475:ref:refs/heads/main`으로 고정했다. 모의 계획에서 타 저장소·브랜치 거부를 확인했다. 워크플로의 배포 작업에도 저장소와 브랜치 조건을 추가했다.
- [x] 서울 리전에 Terraform 전용 버킷 `velog-web-tfstate-apne2-27573537964c`을 생성했다. 버전 관리와 퍼블릭 접근 차단 4개 항목, SSE-S3 암호화, ACL 비활성화를 확인했다. 생성 직후 객체 버전과 삭제 마커는 모두 0개였다.
- [x] Git에서 제외한 `infra/terraform/backend.hcl`에 상태 키 `velog-web/terraform.tfstate`, 계정 제한, 암호화, S3 잠금을 설정했다. 기존 파일을 예시로 덮어쓰지 않는다. [AWS 권장 대기 시간](https://docs.aws.amazon.com/AmazonS3/latest/userguide/manage-versioning-examples.html)에 따라 최초 상태 쓰기는 2026-12-21 00:23 KST 이후에 진행한다.

```text
infra/README.md와 infra/terraform을 읽고 서울 리전에서 아래 읽기 전용 조회만 해 줘.
export AWS_PROFILE=velog
aws sts get-caller-identity
aws ec2 describe-vpcs --region ap-northeast-2
aws ec2 describe-subnets --region ap-northeast-2
aws ec2 describe-route-tables --region ap-northeast-2
aws acm list-certificates --region ap-northeast-2
aws iam list-open-id-connect-providers
계정과 VPC, AZ별 서브넷·라우팅, 인증서, GitHub OIDC를 정리해 줘.
4절을 보고 redis_mode를 추천해 줘. 기본은 elasticache야.
기존 backend.hcl과 terraform.tfvars를 유지하고 아직 채워야 할 설정을 정리해 줘.
AWS 변경, Terraform 실행, 자격 증명 수정은 금지야.
```

초안 검토 시 다음을 확인한다.

- 최초 생성 전에만 전용 상태 키가 비어 있는지 확인한다. ECR 생성 후에는 같은 버전 관리 버킷·상태 키와 `encrypt = true`, `use_lockfile = true`를 유지한다.
- 기존 VPC·서브넷·라우팅·NAT·ACM과 이미 등록된 OIDC 공급자는 그대로 둔다. 이 모듈의 `private_subnet_ids`는 ECS와 캐시의 배치 위치다. 이번 배포에서는 `public_subnet_ids`와 같은 값을 사용한다. 공인 IP는 ECS 태스크에 할당하며 새 ALB 보안 그룹에서 오는 TCP 3000만 허용한다. 기본 ElastiCache는 새 태스크 보안 그룹에서 오는 TCP 6379만 허용한다.
- 현재 `name_prefix = "velog-web"`, `create_dns_record = true`, `domain_name = "canary.velog.io"`, `enable_github_oidc = true`를 유지한다. OIDC를 끄면 배포 역할과 정책이 삭제 대상으로 잡힌다. DNS 생성을 끄면 Terraform이 카나리 레코드 삭제를 계획한다. 운영 도메인은 이 레코드와 별도로 관리한다.
  `github_repository`에는 `velog-io/velog-web`, `github_branch`에는 `main`을 넣는다.
- `environment`와 빌드용 `VITE_*`에는 공개값만 넣는다. `secrets`에는 SSM 또는 Secrets Manager 전체 ARN만 넣는다.
  로컬 설정·상태·계획 파일은 커밋하지 않는다.

<a id="first-ecs-gate"></a>

### ECS 배포 검증 · GeoLite2, Turnstile, GA4

**SSM 7/7 등록 완료** — 첫 태스크 정의 `velog-web:1`의 MaxMind·Turnstile 설정 4개에 `velog-web:2`부터 GA4 설정 3개를 추가했다. 새 태스크를 시작하기 전에 아래 7개 경로가 모두 존재해야 한다.

- [x] Terraform의 계정과 리전이 SSM 등록 대상(`AWS_PROFILE=velog`, `ap-northeast-2`)과 일치한다. `name_prefix`는 `velog-web`이다.
- [x] `velog` 프로필 서울 리전에 `/velog-web/TURNSTILE_SECRET_KEY`를 SecureString 버전 1로 신규 등록하고 기존 운영 키와 일치함을 확인했다. 재등록하지 않는다.
- [x] `/velog-web/TURNSTILE_GATE_SECRET`에 32바이트 난수를 SecureString 버전 1로 신규 등록했다. 배포 시 재생성하지 않는다.
- [x] MaxMind 계정 ID와 라이선스 키를 각각 SSM SecureString 버전 1로 신규 등록하고 로컬 값과 대조했다. 재등록하거나 덮어쓰지 않는다.
- [x] 2026-12-21 KST 카나리 통계 503 대응으로 기존 GA4 설정 3개를 SSM SecureString 버전 1로 등록하고 원본과 대조했다. SSM에서 읽은 설정으로 로컬에서 앱의 30일 요약·순위 조회가 모두 성공했다. Terraform 테스트 8개 통과, 적용 후 전체 계획은 변경 0건이다.
- [x] 기존 이미지를 유지해 카나리 ECS 서비스를 `velog-web:2`로 전환했다. 배포 상태 `COMPLETED`, 서울 2a·2c ALB 대상 모두 healthy, `/healthz` 200, 비로그인 `/api/stats` 401을 확인했다.
- [ ] 전환 후 로그인된 카나리 `/stats?days=30`에서 일별 통계와 인기 포스트·유입 경로가 함께 표시되는지 확인한다. 전환 중의 503은 이전 태스크에서 발생했다.

| 등록된 SSM 경로 | 용도 |
| --- | --- |
| `/velog-web/GEOIPUPDATE_ACCOUNT_ID` | 로컬 `.env.local`에서 확인한 MaxMind 계정 ID |
| `/velog-web/GEOIPUPDATE_LICENSE_KEY` | 같은 계정의 GeoLite2 다운로드 키. 로컬에서 발급·검증 완료 |
| `/velog-web/TURNSTILE_GATE_SECRET` | 모든 태스크에서 공유하는 `vl_clear` 서명용 난수 32바이트 이상. 최초 한 번 생성하고 배포마다 유지 |
| `/velog-web/TURNSTILE_SECRET_KEY` | Cloudflare에서 운영 도메인에 허용된 Turnstile 위젯의 서버 비밀키. 공개 사이트 키와 한 쌍인지 확인 |
| `/velog-web/GA_PROPERTY_ID` | 통계 조회 대상 GA4 속성의 숫자 ID |
| `/velog-web/GA_CLIENT_EMAIL` | GA4 속성 읽기 권한이 있는 서비스 계정 이메일 |
| `/velog-web/GA_PRIVATE_KEY` | 같은 서비스 계정의 개인 키 |

- [ ] 기본 공개 사이트 키를 변경했다면 ECS `environment.TURNSTILE_SITE_KEY`와 빌드용 `VITE_TURNSTILE_SITE_KEY`를 맞춘다. 고객 관리형 KMS 키를 쓰는 경우 실행 역할의 복호화 권한도 확인한다.
- [x] 최초 배포에서 `TURNSTILE_GATE_MODE=enforce`, 네 개의 `secrets[].valueFrom` ARN과 두 서버의 정상 기동을 확인했다. 다른 경로의 기존 키를 사용하면 `var.secrets`에서 같은 이름의 ARN만 재지정한다. ECS 태스크에서 MaxMind 다운로드 및 리디렉션, Google 크롤러 목록, Turnstile 검증, Google OAuth 및 GA4 Data API용 HTTPS 통신이 가능해야 한다.
- [ ] **배포 후 DNS 전환 전** 실제 한국 IP에서 글이 열리고 대상 국가(SG·CN·VN·ID·TH)에서 인증 전 403, 인증 후 `vl_clear` 발급과 글 열람이 되는지 확인한다. 국가 헤더를 보내는 방식으로는 테스트할 수 없다. 별도 v2·v3 API 도메인에는 이 설정이 적용되지 않는다.

ECS가 새 태스크를 시작할 때마다 값을 읽는다. 키 원문은 GitHub Actions에 등록할 필요가 없다. 키를 교체하면 새 배포를 시작해 태스크를 갱신한다. `enforce`에서 비밀키나 초기 국가 DB가 없으면 운영 서버 시작이 실패하므로 첫 배포 전에 준비를 끝낸다.

### ③ Terraform 초기화 → ECR → 첫 이미지 → 전체 인프라

- [x] 이 Mac에서 Terraform 1.13.5로 S3 초기화를 마치고 서울 리전 `velog-web` ECR만 생성했다. 추가 1건, 변경·삭제 0건이다. 카나리 DNS와 배포 IAM 역할·정책 추가 후 전용 상태의 관리 리소스는 이 저장소를 포함해 32개다. 최초 생성 계획들은 재적용하지 않는다.
- [x] 첫 이미지 `local-a095f0e-20261220152923`와 해당 계획 `initial.tfplan`은 보존했다. 이전 이미지의 ECR 검사 결과는 CRITICAL 2건, HIGH 21건, MEDIUM 25건, LOW 6건이다. 기존 계획은 이전 이미지를 가리키므로 적용하지 않는다.
- [x] **첫 배포 이미지** — 이 Mac의 커밋 전 작업 사본을 공식 Bun 1.4.4 Alpine 기반으로 바꾸고 OS 패치를 적용해 `linux/arm64`로 다시 빌드했다. 서울 리전 `velog-web` ECR에 새 태그 `local-a095f0e-20261220153737`로 푸시했고 로컬 이미지 ID와 원격 매니페스트의 구성 다이제스트가 일치한다. ECR 이미지 다이제스트는 `sha256:9993d89973e30ac6fed4f461e4a3b5e889d245ba5100f4298dde6989eead091d`다. 로컬 `image_tag`에 반영했다. 태그를 재사용하지 않는다.
- [x] 외부 네트워크를 차단하고 테스트 국가 DB와 가짜 키로 `enforce` 기동, 헬스 체크 200, 카나리 `noindex`, 테스트 대상 국가의 글 요청 403과 정상 종료를 확인했다. 컨테이너에서 서버 테스트 142개 통과, Redis 연동 1개 생략. 정적 파일 생성 테스트에는 임시 쓰기 디렉터리를 연결했다.
- [x] Terraform 모의 테스트 7개 통과. 실제 계획에서 캐시 주소가 생성 후 결정되므로 모의 주소로 ECS의 `REDIS_URL` TLS 연결 문자열, `enforce` 및 SSM 네 경로를 함께 검증했다.
- [x] **새 이미지 ECR 재검사 완료** — 2026-12-21 00:40 KST 기준 CRITICAL 0건, HIGH 4건, MEDIUM 1건, LOW 0건이다. 모두 BusyBox이며 Alpine 3.24 저장소에서 설치 가능한 최신 버전은 설치된 `1.37.0-r32`였다. 다음 빌드에서 BusyBox 패치 여부를 확인한다.
- [x] **Terraform 적용 완료** — `initial-local-a095f0e-20261220153737.tfplan`으로 추가 28건, 변경 0건, 삭제 0건. 이후 전체 계획에서 차이 없음. 전용 S3 상태를 유지한다. 기존 운영 서비스와 DNS는 건드리지 않았으며 이 최초 적용 시점에는 GitHub OIDC가 꺼져 있었다.
- [x] ECS `velog-web` 클러스터의 동명 서비스가 `COMPLETED` 상태에 도달했다. 서울 2a·2c의 ARM64 태스크 각 1개가 위 이미지 다이제스트와 일치하고 두 ALB 대상 모두 healthy였다. 자동 확장은 2~10개다.
- [x] 새 ElastiCache `velog-web-redis`는 Valkey 8.0.1 `cache.t4g.micro` 단일 노드로 자동 장애 조치는 꺼져 있다. TLS와 저장 암호화가 켜져 있고 새 태스크 보안 그룹에서만 6379로 연결된다.
- [x] 신규 ALB 직접 확인 결과 HTTP 301, HTTPS 인증서 검증 성공, `/healthz`와 `/robots.txt` 및 홈 200, 카나리 `noindex`, 홈 SSR 캐시 MISS → HIT. 실제 국가별 인증 흐름은 위 체크리스트에 남아 있다.

DNS를 바꾸지 않고 새 ALB의 카나리 응답을 확인하는 명령이다.
```sh
curl --noproxy '*' --connect-to canary.velog.io:443:velog-web-alb-281599062.ap-northeast-2.elb.amazonaws.com:443 -fsS -D - https://canary.velog.io/healthz
```

**최초 생성 참고용 절차**

기본 이름은 `velog-web`과 `velog-web-*`이며 로그 그룹은 `/ecs/velog-web`이다.
**두 계획 모두 새 전용 리소스 추가만, 변경 0건, 삭제 0건이어야 한다.** 다르면 즉시 중단한다.
```sh
cd infra/terraform
export AWS_PROFILE=velog
terraform init -backend-config=backend.hcl
terraform validate
terraform plan -target=aws_ecr_repository.app -out=ecr.tfplan
terraform show ecr.tfplan
```

ECR만 승인한 뒤 실행한다. 첫 배포는 롤백할 이전 이미지가 없다.
```sh
terraform apply ecr.tfplan
terraform output -raw ecr_repository_url
```

푸시 승인 후 같은 디렉터리에서 실행한다. `TAG`는 tfvars의 `image_tag`와 맞춘다.
```sh
export AWS_REGION=ap-northeast-2
ECR=$(terraform output -raw ecr_repository_url)
TAG="local-$(git rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M%S)"
docker buildx build --platform linux/arm64 --load -t "velog-web:${TAG}" ../..
# 로컬 검증 후 tfvars에 같은 image_tag를 설정하고 새 태그인지 확인한다.
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "${ECR%%/*}"
docker tag "velog-web:${TAG}" "${ECR}:${TAG}"
docker push "${ECR}:${TAG}"
```

푸시 성공 후 전체 계획을 확인한다.
```sh
PLAN="initial-${TAG}.tfplan"
test ! -e "$PLAN" && terraform plan -out="$PLAN" && terraform show "$PLAN"
```

전체 계획 승인 후 실행한다.
```sh
terraform apply "$PLAN"
terraform output
```

**Redis 설정 변경 시 주의** — ECS 서비스는 생성 후 `task_definition`과 `desired_count` 변경을 무시한다.
Redis URL·환경 변수·CPU·메모리를 바꾸면 Terraform이 만든 새 리비전의 이미지까지 확인하고
서비스에 수동으로 반영한다. Actions는 **현재 서비스 리비전**에서 이미지만 교체한다.

### ④ GitHub 자동 배포와 검증

- [x] 비공개 `velog-io/velog-web`의 `main`과 ②의 OIDC 접두사를 GitHub API로 대조했다. 계정에 없던 `https://token.actions.githubusercontent.com` 공급자를 `sts.amazonaws.com` 대상으로 신규 등록했다. Terraform은 이 공급자를 조회만 한다.
- [x] Terraform으로 `velog-web-deploy` 역할과 인라인 정책만 생성했다. 추가 2건, 변경·삭제 0건이며 적용 후 전체 계획에서 차이가 없었다. 실제 신뢰 정책이 ②의 정확한 `main` subject만 허용함을 확인했다.
- [x] IAM 시뮬레이터로 전용 ECR 저장소, 태스크 정의 패밀리, ECS 서비스와 두 태스크 역할에 대한 배포 권한을 검증했다. 다른 서비스·패밀리·저장소 갱신과 Route 53 변경, 직접 SSM 조회는 거부됐다. 태스크 정의 조회와 ECR 로그인은 서울 리전 범위로 허용한다.
- [x] GitHub Actions 변수 7개를 신규 등록하고 대조했다. `AWS_REGION`은 `ap-northeast-2`, `AWS_DEPLOY_ROLE_ARN`은 Terraform의 `deploy_role_arn`, `ECR_REPOSITORY`·`ECS_CLUSTER`·`ECS_SERVICE`·`ECS_CONTAINER_NAME`·`ECS_TASK_DEFINITION_FAMILY`는 모두 `velog-web`이다. 기본 빌드 플랫폼은 `linux/arm64`다. AWS 액세스 키 및 앱 비밀값은 등록하지 않았다.
- [x] 워크플로 문법 검사 및 Terraform 모의 테스트 7개 통과. 설정 후 카나리는 `velog-web:1`에서 2/2 정상, 일반 HTTPS 헬스 체크는 200이었다.
- 이전 실패 작업(`a095f0e` 등)을 재실행하면 GeoIP와 Alpine 변경이 빠진 옛 버전이 배포될 수 있다. 설정 당시 `main`에는 브랜치 보호가 설정돼 있지 않았다.
- `main` 푸시 후 해당 커밋의 CI와 Deploy를 확인한다. 배포는 현재 활성 태스크 정의를 복사해 이미지만 교체한다. `velog-web:2`부터 적용한 SSM 참조 7개와 `enforce`가 유지되는지, 새 이미지 다이제스트와 실행 리비전, ALB 대상 및 카나리 HTTPS가 정상인지 확인한다. 수동 실행의 기본 `dry_run=true`는 AWS 인증과 실제 배포를 건너뛴다.

읽기 전용 재확인 명령

```sh
REPO=velog-io/velog-web
gh variable list -R "$REPO" --json name --jq '.[].name'
gh run list -R "$REPO" --branch main --limit 5
AWS_PROFILE=velog aws ecs describe-services --region ap-northeast-2 --cluster velog-web --services velog-web --query 'services[0].[taskDefinition,runningCount,desiredCount,deployments[0].rolloutState]'
curl -fsS https://canary.velog.io/healthz
```

### SSR 캐시 삭제 (선택 사항)

1. 환경별로 `openssl rand -hex 32`를 한 번 실행해 키를 만든다. Redis 사용자에게 `SCAN`과 `DEL` 권한을 부여한다.
2. ECS 태스크에 `CACHE_PURGE_API_KEY`가 필요하다. 키를 Secrets Manager 또는 SSM SecureString에 저장하고 Terraform의 `var.secrets`에 `CACHE_PURGE_API_KEY`를 이름으로, 전체 ARN을 값으로 추가한다. `var.environment`에 같은 이름으로 키 원문을 직접 넣을 수도 있지만 Terraform 상태와 태스크 정의에 평문이 남는다. 두 방식 중 하나만 사용한다.
3. 새 태스크 정의의 이미지를 확인하고 해당 리비전을 ECS 서비스에 반영한다. GitHub Actions의 저장소 Secret `CACHE_PURGE_API_KEY`에는 동일한 키 원문을, Variable `APP_BASE_URL`에는 배포 대상 앱의 HTTPS 기본 주소를 등록한다.
4. 실제 배포에서 롤백 검사까지 통과하면 홈 캐시를 삭제한다. 두 설정 중 하나라도 비어 있으면 안내만 남기고 건너뛴다. `dry_run`에서는 이 단계를 실행하지 않는다.

수동 실행 전 셸에 `APP_BASE_URL`과 `CACHE_PURGE_API_KEY`를 설정하고 **아래 명령 중 하나만 선택**한다. 인증 헤더는 두 방식 중 어느 것이든 쓸 수 있다. **본문을 생략하면 전체 삭제**되며 요청 제한 카운터는 유지된다.

```bash
# 홈(/)과 홈의 쿼리 변형만 삭제
curl -fsS -X POST "${APP_BASE_URL%/}/api/cache/purge" \
  -H "Authorization: Bearer $CACHE_PURGE_API_KEY" \
  -H 'Content-Type: application/json' --data '{"paths":["/"]}'

# 현재 네임스페이스의 SSR 캐시 전체 삭제
curl -fsS -X POST "${APP_BASE_URL%/}/api/cache/purge" \
  -H "X-Cache-Purge-Key: $CACHE_PURGE_API_KEY" \
  -H 'Content-Type: application/json' --data '{"all":true}'

# 본문이 비어 있어도 전체 삭제
curl -fsS -X POST "${APP_BASE_URL%/}/api/cache/purge" \
  -H "Authorization: Bearer $CACHE_PURGE_API_KEY"
```

### ⑤ 운영 트래픽 점진 전환

```text
운영 DNS는 유지하고 인증서에 포함된 호스트로 새 ALB를 검증해 줘. 필요하면 비어 있는
스테이징 도메인만 제안해 줘. 대상 상태, SSR, 정적 파일, 로그인, 오류율과 로그를 점검해 줘.
기존 DNS 값과 복구 절차, 단계별 전환·중단 기준을 정리하고 내 승인 전에는 DNS를 바꾸지 마.
```

`infra/terraform`에서 인증서가 `velog.io`를 포함할 때 아래처럼 연결 대상만 바꾼다.
```sh
ALB=$(terraform output -raw alb_dns_name)
curl -i --connect-to "velog.io:443:$ALB:443" https://velog.io/healthz
curl -i --connect-to "velog.io:443:$ALB:443" https://velog.io/
```

**2026-12-21 카나리 연결 완료.** Route 53 공개 영역에 `canary.velog.io` A 별칭을 신규 ALB `velog-web-alb-281599062.ap-northeast-2.elb.amazonaws.com`으로 추가했다. Terraform 적용 결과는 추가 1건, 변경·삭제 0건이다. 기존 37개 레코드는 전후 해시가 일치했다. 권한 네임서버 4곳과 Google·Cloudflare 공개 DNS에서 확인했다. Google 공개 DNS를 사용한 검증에서 HTTPS 인증서, 헬스 체크와 홈 HTTP 200, `noindex` 및 홈 캐시 MISS → HIT를 확인했다.

운영 `velog.io` 레코드는 그대로 둔다. 별도 승인 없이 트래픽을 전환하지 않는다.
공개 글의 응답에서 카나리에만 `X-Robots-Tag: noindex`가 있는지 확인한다. SSR 캐시 HIT와 MISS 모두 canonical과 `og:url`은 `https://velog.io`의 원문을 가리켜야 한다.
승인 후 기존 DNS 관리 절차로 소량부터 전환한다. 단계마다 5xx·지연·대상 상태를 보고 악화되면 이전 대상으로 돌린다.
ECS 자동 롤백은 DNS를 복구하지 않는다.

## 4. Redis 선택지와 예상 월 비용

**기본 추천은 `redis_mode = "elasticache"`로 Valkey 단일 노드**다. 여러 태스크가 캐시와 카운터를 공유하고
AWS가 패치·복구를 맡는다. 단일 노드는 장애 조치가 없어 복구 중 캐시와 Redis 기반 요청 제한을 건너뛴다.

- `elasticache` — Valkey 8.0, TLS와 저장 암호화. 두 AZ에서 `redis_num_cache_clusters = 2`면 자동 장애 조치가 켜진다.
- `ec2` — 사설 IP의 Valkey로 비용을 줄인다. TLS가 없고 패치·모니터링·복구는 직접 맡는다.
- `none` — Redis를 만들지 않는다. 외부 `REDIS_URL`도 없으면 SSR 캐시는 꺼지고 요청 제한을 켜도 태스크별 메모리를 쓴다.

서울(ap-northeast-2), 월 730시간, USD. AWS Price List 공개 API 발행일은 ElastiCache·ECS 2026-12-10, EC2 2026-12-19다.

| 구성 | 산식 | 월 예상 |
|---|---|---|
| ElastiCache Valkey cache.t4g.micro | $0.0192/h × 730 × 노드 수 | 1개 $14.02, Multi-AZ 2개 $28.03 |
| 같은 사양 Redis OSS | $0.024/h × 730 | $17.52 |
| EC2 Linux t4g.micro + gp3 8 GiB, 공인 IPv4 없음 | $0.0104/h × 730 + $0.0912/GB-월 × 8 | $7.59 + $0.73 ≈ $8.32 |
| Fargate ARM Redis 컨테이너(비교용) | (0.25 × $0.03725/vCPU-h + 0.5 × $0.00409/GB-h) × 730 | 1개 $8.29, 2개 $16.58 |

사이드카는 태스크 수만큼 비용이 들고 캐시를 공유할 수 없다. 현재 Terraform 선택지에는 없다.

- 운영 웹 2개는 ARM 0.5 vCPU·1 GiB 기준 `2 × (0.5 × 0.03725 + 1 × 0.00409) × 730` ≈ $33.16.
- ALB는 `0.0225 × 730` ≈ $16.43에 공인 IPv4 2개 `2 × 0.005 × 730` = $7.30을 더해 약 $23.73.
- LCU($0.008/LCU-h) 월 $1~10, ECR·CloudWatch 로그 월 $1~5를 가정하면 추가 합계는 $2~15.
- 스테이징은 `min_capacity = 1`, `cpu = 256`, `memory = 512`로 웹 1개 $8.29. 단일 태스크는 AZ 장애에 취약하다.

| 월 합계 | 웹 + 전용 ALB + Redis + LCU·저장·로그 | 예상 |
|---|---|---|
| 운영 + Valkey 관리형 | 33.16 + 23.73 + 14.02 + (2~15) | 약 $73~86 |
| 운영 + EC2 Redis | 33.16 + 23.73 + 8.32 + (2~15) | 약 $67~80 |
| 스테이징 + Valkey 관리형 | 8.29 + 23.73 + 14.02 + (2~15) | 약 $48~61 |
| 스테이징 + EC2 Redis | 8.29 + 23.73 + 8.32 + (2~15) | 약 $42~55 |
| 스테이징 Redis 없음 | 8.29 + 23.73 + (2~15) | 약 $34~47 |

최소 태스크 수 기준이며 증설·NAT·데이터 전송 비용은 별도다. 기존 네트워크는 그대로 두고
내부 API 주소가 있으면 SSR의 `API_*_HOST`에 지정해 NAT 경유를 줄인다. 브라우저용 주소는 공개로 유지한다.
사용량이 쌓이면 고정 부하는 Savings Plans, 중단 가능한 작업은 Fargate Spot을 검토한다.

## 본인 전용 통계

- 프로필 메뉴의 내 통계는 `/stats`, 내 글의 통계 링크는 `/post-stats/$postId`를 연다. 기본은 최근 30일이다. 7·30·90일 또는 직접 선택으로 기간을 정한다. 직접 선택은 한국 시간 기준 오늘까지 시작일과 종료일을 포함해 최대 731일이다.
- `GET /api/stats`는 서버에서 세션을 매번 확인한다. `days` 또는 `startDate`와 `endDate` 쌍(YYYY-MM-DD)으로 조회하며 선택적인 `postId` 또는 `slug`를 받는다. `view=summary`와 `view=rankings`로 요약과 순위를 분리해 조회하며 `view=posts`는 계정 포스트 목록과 상위 5개 글의 추이를 반환한다. 글은 ID와 작성자 계정을 대조한다. 비로그인은 401, 다른 사람의 글과 존재하지 않는 글은 모두 404다. 페이지와 API는 공유 캐시에서 제외한다.
- 서버에 GA4 읽기 권한이 있는 서비스 계정의 `GA_CLIENT_EMAIL`, `GA_PRIVATE_KEY`와 숫자형 `GA_PROPERTY_ID`를 설정한다. 공개 측정 ID와 별개이며 VITE_를 붙이지 않는다. 속성 시간대는 서울 기준이다. 로컬 프록시 모드에서 `VELOG_STATS_ENV_FILE`로 기존 통계 앱의 환경 파일 경로를 지정하면 위의 세 설정만 읽는다.
- 계정 합계는 프로필과 하위 경로를 포함한다. 포스트는 현재 URL 기준이므로 URL 변경 전 기록은 합산되지 않는다. 유입 경로와 인기 포스트는 각각 조회수 상위 500개 원본 경로에서 집계한 상위 10개다. 포스트별 탭은 상위 10,000개 경로를 집계하고 50개씩 표시한다. 유입 URL은 도메인만 반환한다.
- 캐시는 프로세스당 최대 500개, 직렬화된 통계 기준 16 MiB까지 보관한다. 계정 ID, 글 ID와 경로, 기간, 조회 종류, 한국 날짜를 구분한다. 5분까지 재사용하고 15분 이내에는 기존 응답을 먼저 보내면서 백그라운드에서 갱신한다. 재시작 시 첫 조회는 GA 응답을 기다린다.
