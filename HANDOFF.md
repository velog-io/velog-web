# velog-web 인수인계 · 맥북에서 첫 ECS 배포까지

## 1. 프로젝트 현재 상태

**로컬 `main` · HEAD `[이전 리비전]` · 미푸시.** 작성 시점에 `git remote -v` 출력이 없고
추적 브랜치도 없다. 맥북에서는 `.git`까지 포함된 작업 사본을 열고 아래부터 확인한다.
```sh
git status -sb
git remote -v
git log -1 --oneline
```

- Bun + TanStack Start SSR. `server.ts`가 srvx로 빌드 결과와 정적 파일을 서빙한다. 스타일은 CSS Modules.
- Redis로 익명 SSR HTML과 요청 제한 카운터를 공유한다. 요청 제한과 Turnstile 게이트는 기본 꺼짐.
- GEO는 JSON-LD, canonical, `/robots.txt`, `/llms.txt`, 공개 글 Markdown까지 지원한다.
- Lighthouse 최적화로 Brotli/gzip, KaTeX CSS 분리, LCP 썸네일 우선 로딩, 이미지 크기 예약(CLS 0 목표)을 적용했다.
- Terraform으로 ECS Fargate ARM64 온디맨드 2~10개, ALB, ECR, 선택형 Redis를 구성한다.
  GitHub Actions는 CI 통과 후 OIDC로 AWS 역할을 받아 롤링 배포한다. [인프라 상세](infra/README.md)

최근 주요 커밋

| 커밋 | 변경 |
|---|---|
| `[이전 리비전]` | Redis 3개 모드와 ECS `REDIS_URL` 연결 |
| `[이전 리비전]` | 온디맨드 전용으로 전환, 기존 서브넷 읽기 전용 유지 |
| `[이전 리비전]` | CPU·메모리·ALB 요청량 기반 자동 확장 |
| `[이전 리비전]` | CI와 OIDC 기반 ECS 배포 추가 |
| `[이전 리비전]` | 독립 Fargate 인프라와 배포 가이드 추가 |
| `[이전 리비전]` | `/healthz`, 정상 종료 처리, 운영 Dockerfile 추가 |
| `[이전 리비전]` | LCP 이미지 우선순위와 CLS 개선 |
| `[이전 리비전]` | KaTeX CSS 분리와 데모 글 지연 로딩 |
| `[이전 리비전]` | Brotli/gzip 압축과 SSR 캐시 호환 처리 |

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
배포 단계에는 AWS CLI, Terraform 1.10+, Docker Buildx, GitHub CLI(`gh`)와 해당 계정 로그인이 필요하다.

### ① 로컬 빌드·테스트·브라우저 스모크

```text
HANDOFF.md 2절대로 설치, 타입체크, 테스트, 운영 빌드 후 실 API 프록시로 서버를 띄워 줘.
curl로 전체 경로와 Markdown 협상을 확인하고 로컬 Redis가 있으면 MISS → HIT도 확인해 줘.
브라우저에서 홈 → 글 상세 이동과 새로고침, 글쓰기·설정 진입을 확인해 줘.
이미지 밀림, 콘솔 오류, 실패한 네트워크 요청과 실제 확인 못 한 항목을 구분해 보고해 줘.
실제 발행·저장, 코드 수정, 커밋, AWS 작업은 하지 마.
```

### ② 기존 AWS 조회와 로컬 설정 초안

```text
infra/README.md와 infra/terraform을 읽고 서울 리전에서 아래 읽기 전용 조회만 해 줘.
aws sts get-caller-identity
aws ec2 describe-vpcs --region ap-northeast-2
aws ec2 describe-subnets --region ap-northeast-2
aws ec2 describe-route-tables --region ap-northeast-2
aws acm list-certificates --region ap-northeast-2
aws iam list-open-id-connect-providers
aws s3 ls
계정과 VPC, AZ별 서브넷·라우팅, 인증서, GitHub OIDC, 상태 버킷 후보를 정리해 줘.
4절을 보고 redis_mode를 추천해 줘. 기본은 elasticache야.
두 .example을 바탕으로 infra/terraform/backend.hcl과 terraform.tfvars 초안만 만들어 줘.
기존 파일은 덮어쓰지 말고 미확인 값은 표시해 줘. AWS 변경, Terraform 실행, 자격 증명 수정은 금지야.
```

초안 검토 시 다음을 확인한다.

- 버전 관리된 S3 버킷에 **비어 있는 전용 상태 키**, `encrypt = true`, `use_lockfile = true`. 버킷 목록만으로는 확인할 수 없다.
- 기존 VPC·서브넷·라우팅·NAT·ACM·OIDC는 그대로 둔다. ALB는 서로 다른 AZ의 퍼블릭 서브넷 2개 이상,
  태스크는 ECR·S3·로그·비밀 저장소·외부 API에 접근 가능한 프라이빗 서브넷을 쓴다.
- 충돌 없는 `name_prefix`, `create_dns_record = false`, `enable_github_oidc = true`를 확인한다.
  `github_repository`에는 만들 저장소의 정확한 `OWNER/REPO`, `github_branch`에는 `main`을 넣는다.
- `environment`와 빌드용 `VITE_*`에는 공개값만 넣는다. `secrets`에는 SSM 또는 Secrets Manager 전체 ARN만 넣는다.
  로컬 설정·상태·계획 파일은 커밋하지 않는다.

### ③ Terraform 초기화 → ECR → 첫 이미지 → 전체 인프라

```text
HANDOFF.md ③ 순서로 진행해 줘. 각 plan마다 terraform show 결과와 계정·리전·이름을 보여 주고 멈춰.
두 계획 모두 velog-web 전용 리소스 추가만 허용해. 0 to change, 0 to destroy가 아니거나
기존 리소스 변경·교체, 예상 밖의 생성이 보이면 중단해. 각각 내 승인 후 저장한 계획만 apply해 줘.
ECR만 만든 뒤 이미지 태그와 대상을 확인받고 ARM64 이미지를 푸시해. 그다음 전체 계획을 검토하자.
운영 DNS는 건드리지 마.
```

기본 이름은 `velog-web`과 `velog-web-*`이며 로그 그룹은 `/ecs/velog-web`이다.
**두 계획 모두 새 전용 리소스 추가만, 변경 0건, 삭제 0건이어야 한다.** 다르면 즉시 중단한다.
```sh
cd infra/terraform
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
TAG=latest
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "${ECR%%/*}"
docker buildx build --platform linux/arm64 -t "$ECR:$TAG" --push ../..
```

푸시 성공 후 전체 계획을 확인한다.
```sh
terraform plan -out=initial.tfplan
terraform show initial.tfplan
```

전체 계획 승인 후 실행한다.
```sh
terraform apply initial.tfplan
terraform output
```

**Redis 설정 변경 시 주의** — ECS 서비스는 생성 후 `task_definition`과 `desired_count` 변경을 무시한다.
Redis URL·환경 변수·CPU·메모리를 바꾸면 Terraform이 만든 새 리비전의 이미지까지 확인하고
서비스에 수동으로 반영한다. Actions는 **현재 서비스 리비전**에서 이미지만 교체한다.

### ④ GitHub 저장소 생성 → 변수 등록 → 첫 main 푸시

```text
OIDC의 OWNER/REPO와 main, 저장소 공개 범위, 원격 유무, 푸시할 커밋과 민감 파일 포함 여부를 먼저 보여 줘.
내 확인 전에는 저장소 생성, remote 추가, 변수 등록, 푸시를 하지 마.
승인 후 HANDOFF.md ④대로 변수 7개를 먼저 등록하고 확인해 줘. 실패하면 푸시하지 마.
첫 main 푸시로 CI와 Deploy를 실행하고 ECS 안정화와 실제 활성 리비전까지 확인해 줘.
```

아래는 **승인 후** 루트에서 실행하는 비공개 저장소 예시다. `OWNER/REPO`를 실제 값으로 바꾼다.
`AWS_REGION`은 tfvars의 `aws_region` 입력값이다. 나머지 6개는 오른쪽의 Terraform 출력과 대응한다.
```sh
REPO=OWNER/REPO
gh repo create "$REPO" --private
git remote add origin "https://github.com/$REPO.git"
velog_tf_output() { terraform -chdir=infra/terraform output -raw "$1"; }
gh variable set AWS_REGION -R "$REPO" --body ap-northeast-2
gh variable set AWS_DEPLOY_ROLE_ARN -R "$REPO" --body "$(velog_tf_output deploy_role_arn)"
gh variable set ECR_REPOSITORY -R "$REPO" --body "$(velog_tf_output ecr_repository)"
gh variable set ECS_CLUSTER -R "$REPO" --body "$(velog_tf_output cluster_name)"
gh variable set ECS_SERVICE -R "$REPO" --body "$(velog_tf_output service_name)"
gh variable set ECS_CONTAINER_NAME -R "$REPO" --body "$(velog_tf_output container_name)"
gh variable set ECS_TASK_DEFINITION_FAMILY -R "$REPO" --body "$(velog_tf_output task_family)"
gh variable list -R "$REPO"
```

ECR은 이름만 넣는다. `DOCKER_PLATFORM` 기본값은 `linux/arm64`다. 변수 7개가 모두 맞으면 실행한다.
```sh
git push -u origin main
gh run list -R "$REPO" --branch main
```

`main` 푸시는 실제 배포다. 수동 실행은 기본 `dry_run=true`라 AWS 로그인·푸시·배포 없이 빌드만 한다.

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

스테이징은 기존 레코드가 없는 이름에만 `create_dns_record = true`, `route53_zone_id`, `domain_name`을 설정한다.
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
