# velog-web Fargate 배포

## 준비

Terraform 1.10 이상, 버전 관리가 켜진 전용 S3 상태 경로, 같은 리전의 기존 VPC와 ACM 인증서가 필요하다. ALB에는 서로 다른 AZ의 기존 퍼블릭 서브넷을 2개 이상 선택한다. 태스크용 서브넷에서는 기존 네트워크를 통해 ECR, S3, 로그, 비밀 저장소와 외부 API에 접근할 수 있어야 한다(NAT 등). GitHub 배포에는 계정에 등록된 GitHub OIDC 공급자가 필요하다.

Terraform은 기존 VPC와 서브넷을 ID로만 참조한다. VPC, 서브넷, 라우팅 테이블, NAT 게이트웨이, 인터넷 게이트웨이, VPC 엔드포인트를 생성하거나 가져오지 않으며 태그를 포함한 설정도 변경하지 않는다. ALB와 태스크에는 각각 새 전용 보안 그룹을 만든다.

기존 인증서, 호스팅 영역과 OIDC 공급자는 참조만 한다. 기존 서비스와 겹치지 않는 `name_prefix`와 **비어 있는 상태 키**를 사용한다. DNS 생성은 기본적으로 꺼져 있다. 켜더라도 기존 레코드를 덮어쓰지 않는다.

```sh
cd infra/terraform
cp -n backend.hcl.example backend.hcl
cp -n terraform.tfvars.example terraform.tfvars
```

- `backend.hcl`에 버킷과 리전을 지정하고 전용 키, 암호화, S3 잠금을 확인한다.
- `terraform.tfvars`에 배포 리전, 기존 VPC ID(`vpc_id`), 인증서 ARN을 입력한다. 첫 배포는 대상 계정의 AWS 프로필을 확인하고 `enable_github_oidc = false`를 유지한다.
- `public_subnet_ids`에는 ALB용 서브넷 ID를, `private_subnet_ids`에는 태스크용 서브넷 ID를 입력한다. `assign_public_ip`의 기본값은 `false`다. NAT 없이 기존 퍼블릭 서브넷에서 태스크를 실행할 때만 `private_subnet_ids`에 해당 퍼블릭 서브넷 ID를 넣고 `assign_public_ip = true`로 설정한다.
- `environment`에는 공개 설정만, `secrets`에는 환경 변수 이름과 SSM 또는 Secrets Manager 전체 ARN만 넣는다. 고객 관리형 KMS 키는 별도 복호화 권한이 필요하다. 로컬 설정과 계획 파일은 커밋하지 않는다.

## 사이트맵

서울 운영 환경의 HTTPS 리스너에서 우선순위 100인 `aws_lb_listener_rule.sitemap[0]`은 모든 호스트의 `/sitemap/*` 요청을 처리한다. [sitemap.tf](terraform/sitemap.tf)는 이 규칙의 전달 대상을 `aws_lb_target_group.moderator[0]`에서 `aws_lb_target_group.app`으로 변경한다. 경로 조건과 우선순위, 기본 동작, 다른 API 경로는 유지한다. **운영의 `moderator_instance_id` 값을 그대로 둔다.** 이 값을 제거하면 롤백에 필요한 대상 그룹, EC2 등록, 보안 그룹 연결까지 제거된다. 이 변수가 없는 신규 환경에서는 기본 HTTPS 동작이 웹으로 전달한다.

### 배포 및 전환 순서

1. 웹 태스크에서 `cache.velcdn.com`과 `ops-storage.velcdn.com`에 HTTPS로 접근할 수 있는지 확인한다. R2 키는 필요 없다. 기존 ALB 규칙을 유지한 채 velog-web을 먼저 배포하고 모든 ECS 태스크가 새 버전으로 교체되어 정상 상태인지 확인한다.
2. ALB 전환 전에는 태스크의 3000번 포트에 직접 요청해 `/robots.txt`, `/sitemap/general.xml`, `/sitemap/posts-7days.xml`, 분기 및 일별 XML의 GET과 HEAD를 확인한다. 이 기간에 공개 robots.txt가 새 분기 URL을 먼저 안내할 수 있으므로 전환 간격을 짧게 둔다. 공개 `/sitemap/*`는 아직 moderator로 전달된다.
3. 웹 배포 후 운영 상태를 사용하는 `infra/terraform`에서 새로 `terraform plan -out=sitemap-web.tfplan`을 생성한다. 기존 규칙의 전달 대상만 제자리에서 변경되는지 검토한다. 규칙 생성·교체, 리소스 삭제 또는 다른 변경이 있다면 적용을 보류하고 상태와 변수를 확인한다. **별도 승인 후에만** 검토한 계획을 `terraform apply sitemap-web.tfplan`으로 적용한다.
4. 전환 후 `https://velog.io`에서 같은 경로를 재검증한다. 리다이렉트 없이 XML이 반환되고 HEAD에 본문이 없으며 아래 캐시 정책이 적용되는지 확인한다. 기존 `/sitemap/sitemap.xml`과 잘못된 날짜의 404, ALB 및 웹 태스크의 5xx도 확인한다.
5. 롤백 시 우선순위 100 규칙의 `target_group_arn`만 `aws_lb_target_group.moderator[0].arn`으로 되돌려 새 계획을 검토하고 승인 후 적용한다. 등록된 moderator의 TCP 3000과 `/sitemap/sitemap.xml` 헬스 체크를 확인한 뒤 필요하면 웹을 롤백한다.

### 원본과 캐시

웹 프로세스마다 `https://cache.velcdn.com/api/sitemaps`의 유효한 목록을 5분간 보관한다. 장애 시 마지막 정상 목록을 쓰고, 초기 조회부터 실패하면 `https://velog.io/sitemap/sitemap.xml`을 쓴다. robots.txt의 HTTP 캐시도 5분이다.

| `/sitemap/` 아래 파일 | 원본 | HTTP 캐시 |
| --- | --- | --- |
| `posts-YYYY-NQ.xml` | R2 | 5분 |
| KST 과거 날짜의 `posts-YYYY-MM-DD.xml` | R2 | 24시간 |
| KST 오늘 날짜의 XML, `posts-7days.xml` | moderator | 5분 |
| `sitemap.xml`, `general.xml`, `posts-recent.xml`, `posts-past.xml`, `posts/숫자.xml` | moderator | 1시간 |

KST 00:00 이상 00:15 미만에 어제 파일이 R2에서 404일 때만 moderator를 조회한다. 임시 응답과 오류는 저장하지 않는다. 스팸 필터로 제외한 과거 날짜는 404를 유지한다.

## GA4 통계

ECS 태스크를 시작하기 전에 `/<name_prefix>/` 아래에 숫자형 `GA_PROPERTY_ID`, 해당 속성을 읽을 수 있는 서비스 계정의 `GA_CLIENT_EMAIL`과 `GA_PRIVATE_KEY`를 SSM SecureString으로 등록한다. 아래 GeoIP·Turnstile 설정까지 총 9개가 필요하다. 이 중 GeoIP 2개는 예약 작업 전용이다. 나머지 7개의 ARN만 ECS 태스크에 전달한다. 로컬 전용 `VELOG_STATS_ENV_FILE`과 공개 측정 ID는 이 용도로 사용할 수 없다.

태스크 정의 변경 시 Terraform 적용 후 새 리비전의 이미지를 확인하고 ECS 서비스에 반영한다. 서비스가 `task_definition` 변경을 무시하기 때문이다. 배포 후 로그인 상태로 `/stats?days=30`에서 요약과 순위가 모두 로드되는지 확인한다.

## GeoLite2 Country

모든 웹 페이지와 웹 `/graphql`의 Turnstile 인증은 클라이언트 IP로 MaxMind GeoLite2 Country DB를 조회한다. 국가 헤더는 무시한다. 태스크가 ALB에서만 트래픽을 받고 ALB가 `X-Forwarded-For`에 접속 IP를 덧붙이면 `TURNSTILE_GATE_TRUSTED_HOPS=1`을 쓴다. 직접 연결은 0이다. 별도 API 도메인은 자체 보호가 필요하다.

- **인증 정보** — `/<name_prefix>/` 아래에 `GEOIPUPDATE_ACCOUNT_ID`, `GEOIPUPDATE_LICENSE_KEY`, `TURNSTILE_GATE_SECRET`, `TURNSTILE_GATE_SITE_KEY`, `TURNSTILE_GATE_SECRET_KEY`를 SSM SecureString으로 등록한다. 운영 갱신 작업은 `/velog-web/` 아래 두 GeoIP 값만 읽는다. ECS는 Turnstile과 GA4 설정, 트래픽 정책만 읽으며 이 값들은 `secrets`에서 ARN을 대체할 수 있다.
- **최초 설정** — Terraform으로 비공개 버킷과 역할을 만든 다음 검증한 Country MMDB를 버킷 루트의 `GeoLite2-Country.mmdb`에 한 번 올린다. GitHub 저장소 변수 `GEOIP_BUCKET`, `GEOIP_UPDATE_ROLE_ARN`에는 각각 Terraform 출력 `geoip_bucket`, `geoip_update_role_arn`을 등록한다. 기존 태스크에서 이전할 때는 새 배포와 롤백 가능 기간이 끝날 때까지 기존 실행 역할의 GeoIP 읽기 권한을 유지한다.
- **페이지뷰 인증** — `TURNSTILE_GATE_SITE_KEY`와 `TURNSTILE_GATE_SECRET_KEY`는 페이지뷰 전용 위젯의 키 쌍이다. `TURNSTILE_GATE_SECRET`은 `vl_clear` 쿠키 서명에만 쓰며 위젯을 바꿔도 유지한다. 글쓰기 위젯은 기존 빌드 변수 `VITE_TURNSTILE_SITE_KEY`를 사용한다.
- **자동 갱신** — [예약 작업](../.github/workflows/geoip.yml)은 KST 매일 09시 17분에 S3의 현행 파일을 기준으로 GeoIP Update를 실행한다. 변경된 파일이 Country 조회 검증을 통과할 때만 S3에 조건부로 교체한다. 실패 시 기존 파일을 유지한다. 수동 실행도 main에서 가능하다.
- **서버** — 배포와 태스크 시작 시 MaxMind에 접속하지 않는다. 태스크는 시작 시 S3에서 유효한 DB를 읽어야 하며 이후 24시간마다 다시 읽는다. 갱신 실패 시 메모리에 있는 직전 DB를 유지한다.
- **외부 관리** — `GEOIP_COUNTRY_DB_PATH`에 읽기 가능한 Country MMDB 파일 경로를 지정하면 내장 다운로드를 끈다. 파일은 외부에서 주기적으로 교체한다. 리더가 변경을 감지해 다시 읽는다.
- **로컬** — `geoipupdate`를 PATH 또는 `.geoip/bin/`에 설치하고 `.env.local`에 계정 ID와 키를 설정한다. `bun run geoip:update`로 `.geoip/GeoLite2-Country.mmdb`를 받을 수 있다. 실데이터와 키는 Git이나 이미지에 넣지 않는다.

로컬은 기본 `off`, Terraform의 ECS 태스크는 `enforce`다. 운영 `enforce`에서 위젯 키 두 개와 쿠키 서명키 중 하나라도 누락되면 서버가 시작하지 않는다. 국가별 `log` 또는 `enforce` 모드에서는 시작할 때 DB가 필요하다. `TURNSTILE_GATE_COUNTRIES=*`는 DB 없이 국가 미상까지 모두 인증 대상으로 삼는다. 갱신 실패 시 메모리의 기존 DB로 계속 처리하므로 경고 로그를 확인한다.

### 페이지 조회 제한

운영에서 `NODE_ENV=production`과 `TURNSTILE_GATE_MODE=enforce`를 함께 쓰면 기본으로 켜진다. `RATE_LIMIT_ENABLED=false`로 끌 수 있다. `GET /api/ip`는 요청 제한에 쓰는 IP만 반환하며 캐시하지 않는다. ALB의 XFF 모드는 `append`, 클라이언트 포트 추가는 비활성화하고 `RATE_LIMIT_TRUSTED_HOPS`와 `TURNSTILE_GATE_TRUSTED_HOPS`를 모두 1로 둔다.

페이지 조회와 앱 내부 이동은 IP별로 합산한다. Redis 장애 시 요청을 통과시킨다. 운영 응답은 조회 한도와 잔여 횟수를 숨긴다. 시간제 차단(429)에만 `Retry-After`로 남은 초를 알린다. 국가별 인증(403)과 한도 초과 재인증(429)은 `Retry-After` 없이 인증을 요구한다.

### 트래픽 정책 관리

1. [환경변수 예시](../.env.example)의 `TRAFFIC_POLICY` 형식을 참고해 환경별 JSON을 작성한다. 예시 주소와 숫자는 테스트용이다. 운영값을 Git, Terraform 입력값, 빌드 인수, PR, 로그에 남기지 않는다.
2. `/<name_prefix>/TRAFFIC_POLICY`를 SSM SecureString으로 등록한다. ECS 실행 역할은 이 파라미터의 ARN으로 값을 읽는다. 값 변경 후 태스크를 새로 배포한다.
3. 운영 `enforce` 모드에서는 정책이 필수다. 형식 오류가 있으면 기동을 중단한다. 직전 버전을 복원하고 태스크를 다시 배포해 롤백한다.

| JSON 필드 | 형식과 의미 |
| --- | --- |
| `TURNSTILE_GATE_COUNTRIES` | 인증 대상 국가 코드를 쉼표로 구분한다. `*`는 전체, `!CN`처럼 한 코드 앞에 `!`를 붙이면 해당 국가만 제외한다. 두 방식 모두 국가 미상은 인증 대상이다. |
| `RATE_LIMIT_EXEMPT_COUNTRIES` | 반복 초과 차단에서 제외할 국가 코드를 쉼표로 구분한다. 빈 문자열도 가능하다. |
| `TURNSTILE_GATE_TTL_SECONDS` | 인증 쿠키 유효 시간(초), 300~604800 |
| `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS` | 허용 조회 수와 집계 기간(초) |
| `RATE_LIMIT_STRIKE_LIMIT`, `RATE_LIMIT_STRIKE_WINDOW_SECONDS`, `RATE_LIMIT_BLOCK_SECONDS` | 반복 초과 횟수(2 이상), 집계 기간과 차단 기간(초) |
| `CRAWLER_FEEDS` | 신뢰하는 HTTPS 주소 `url`, 형식 `format`(`json` 또는 `sail`), 소문자 토큰 배열 `agents`로 구성한다. IP만 검사하는 JSON은 토큰을 생략한다. 빈 피드 배열은 예외를 허용하지 않는다. |
| `CRAWLER_REFRESH_SECONDS`, `CRAWLER_RETRY_SECONDS`, `CRAWLER_MAX_AGE_SECONDS` | 갱신, 실패 후 재시도, 캐시 유효 시간(초). 갱신 주기는 유효 시간 이하여야 한다. |

모든 숫자는 양의 정수다. 정책의 각 필드는 개별 환경변수보다 우선한다. 크롤러 피드로 나가는 HTTPS 연결이 필요하다. 유효한 대역 정보를 얻지 못하면 해당 예외를 적용하지 않는다.

## Redis

Velog의 SSR HTML 캐시와 요청 횟수 제한에는 기본값인 **ElastiCache Valkey 단일 노드**를 권장한다. 여러 웹 태스크가 캐시와 카운터를 공유하고 AWS가 패치와 노드 복구를 관리한다. 단일 노드는 장애 조치 대상이 없어 복구 중 연결이 끊길 수 있다. 이때 앱은 캐시를 우회하고 Redis 기반 요청 제한도 일시적으로 건너뛰며 요청을 계속 처리한다.

| `redis_mode` | 구성 | ECS에 자동으로 넣는 `REDIS_URL` |
|---|---|---|
| `"elasticache"` (기본) | Valkey 8.0, `cache.t4g.micro` 1개, 전송 구간 TLS 및 저장 데이터 암호화 | `rediss://<기본 엔드포인트>:6379` |
| `"ec2"` | Amazon Linux 2023 ARM64, `t4g.micro` 1대, 암호화된 gp3 8 GiB, Valkey | `redis://<사설 IP>:6379` (TLS 없음) |
| `"none"` | Redis 리소스를 만들지 않음 | 자동 설정 없음. 외부 Redis를 쓰려면 `environment` 또는 `secrets`에 `REDIS_URL` 지정 |

두 내장 구성 모두 기존 `private_subnet_ids`를 사용한다. 전용 보안 그룹은 ECS 태스크 보안 그룹에서 오는 TCP 6379만 허용한다. 이 접근 제어를 신뢰하므로 별도 인증 토큰을 설정하지 않으며 Secrets Manager에 저장할 암호도 없다. 같은 태스크 보안 그룹을 쓰는 모든 워크로드가 인증 없이 접근할 수 있으므로 다른 서비스에 공유하지 않는다.

- **ElastiCache**는 캐시용이므로 자동 스냅샷을 보관하지 않는다. 서로 다른 AZ의 서브넷을 지정하고 `redis_num_cache_clusters = 2`로 설정하면 기본 노드와 복제본을 두고 Multi-AZ와 자동 장애 조치를 켠다. Redis OSS를 선택하려면 `redis_engine = "redis"`와 호환 버전(예: `redis_engine_version = "7.1"`)을 함께 지정한다.
- **EC2**는 서브넷 ID를 사전순으로 정렬해 첫 번째에 배치한다. 공인 IP와 SSH 키 없이 SSM Session Manager로 접속한다. 기존 NAT 또는 VPC 엔드포인트를 통해 패키지 저장소와 SSM에 접근할 수 있어야 한다. [AL2023의 Valkey 서비스](https://docs.aws.amazon.com/linux/al2023/ug/redis6-to-valkey-al2023.html)는 부팅 시 자동으로 시작하고 루프백과 사설 IP에서만 수신한다. 메모리는 700MB로 제한하고 `allkeys-lru`로 키를 제거하며 RDB 자동 저장과 AOF는 끈다. OS와 Valkey 패치, 모니터링, 장애 복구는 운영자가 담당한다. 최신 AMI로 인스턴스를 교체하면 사설 IP가 바뀔 수 있다.

`environment.REDIS_URL`은 자동 설정을 덮어쓴다. 인증 정보가 포함된 URL은 `secrets.REDIS_URL`에 비밀 ARN으로만 지정한다. 이 경우 일반 환경 변수에는 URL을 추가하지 않는다. URL을 재정의해도 리소스는 선택한 모드대로 생성된다. 출력 `redis_mode`는 선택한 모드이며 `redis_endpoint`, `redis_port`, `redis_url`은 Terraform이 만든 캐시 기준이다. `none`이면 세 연결 값은 모두 `null`이다.

**Redis 연결 설정을 변경한 뒤에는 Terraform이 만든 새 태스크 정의 리비전의 이미지를 확인하고 ECS 서비스에 수동으로 반영한다.** Terraform은 서비스의 `task_definition` 변경을 무시한다. 이후 `deploy.yml`은 서비스가 현재 사용하는 태스크 정의를 복사해 이미지와 GeoIP 설정을 교체하므로 반영한 설정이 유지된다.

### Redis 월 비용 비교

서울 리전(`ap-northeast-2`), 월 730시간 기준이다. AWS Price List 발행일은 ElastiCache와 ECS가 2026-12-10, EC2가 2026-12-19이다. 네트워크 비용은 제외했다.

| 구성 | 단가 | 월 예상 비용 |
|---|---|---|
| ElastiCache Valkey `cache.t4g.micro` | 노드당 $0.0192/시간 | 1개 $14.02, Multi-AZ 2개 $28.03 |
| ElastiCache Redis OSS `cache.t4g.micro` | 노드당 $0.024/시간 | 1개 $17.52 |
| EC2 Linux 온디맨드 `t4g.micro` + gp3 8 GiB, 공인 IPv4 없음 | $0.0104/시간 + gp3 $0.0912/GB-월 | 인스턴스 $7.59 + 디스크 $0.73 ≈ $8.32 |
| Fargate ARM 컨테이너 0.25 vCPU + 0.5 GB (비교용) | $0.03725/vCPU-시간 + $0.00409/GB-시간 | 1개 $8.29, 2개 약 $16.58 |

운영 부담보다 비용 절감이 중요하면 EC2를 선택한다. ElastiCache는 자동 패치와 관리형 복구가 장점이며 Multi-AZ를 켜면 복제본 비용이 추가된다. Fargate 수치는 독립 컨테이너 또는 사이드카에 위 사양을 할당한 예시다. 사이드카는 웹 태스크마다 실행되어 태스크 수에 따라 비용이 늘고 태스크 간에 캐시와 요청 횟수를 공유할 수 없다.

## 최초 생성

먼저 ECR만 만들고 첫 이미지를 준비한다. 아래 두 계획 모두 **추가만 있고 변경과 삭제가 0건**인지, 계정·리전·리소스 이름이 맞는지 검토한 후 각각 실행한다. 예상 밖의 변경이 있으면 중단한다.

```sh
terraform init -backend-config=backend.hcl
terraform plan -target=aws_ecr_repository.app -out=ecr.tfplan
terraform show ecr.tfplan
# 검토 후 최초 1회만
terraform apply ecr.tfplan
terraform output -raw ecr_repository_url
```

승인된 빌드 환경에서 저장소 루트를 컨텍스트로 `linux/arm64` 이미지를 빌드하고 위 ECR 주소에 `image_tag`와 같은 태그로 게시한다(기본 latest). 첫 배포에는 롤백할 이전 버전이 없으므로 이미지가 준비된 뒤 진행한다.

```sh
terraform plan -out=initial.tfplan
terraform show initial.tfplan
# 검토 후
terraform apply initial.tfplan
terraform output
```

## GitHub Actions

Settings → Secrets and variables → Actions → Variables에 다음 값을 등록한다.

| 저장소 변수 | 값 또는 Terraform 출력 |
|---|---|
| DOCKER_PLATFORM | 기본 `linux/arm64`. `cpu_architecture = "X86_64"`이면 `linux/amd64` |
| AWS_REGION | aws_region 입력값 |
| AWS_DEPLOY_ROLE_ARN | deploy_role_arn |
| ECR_REPOSITORY | ecr_repository (이름만) |
| ECS_CLUSTER | cluster_name |
| ECS_SERVICE | service_name |
| ECS_CONTAINER_NAME | container_name |
| ECS_TASK_DEFINITION_FAMILY | task_family |
| APP_BASE_URL | 선택 사항. 배포 후 홈 캐시를 삭제할 앱의 HTTPS 기본 주소 |
| ASSET_BASE_URL | 배포 기본값은 `https://static.velcdn.com/`. 같은 출처에서 제공하려면 `/`로 설정하고 다시 배포한다. |

첫 카나리 배포 검증 후 GitHub OIDC 공급자를 확인하고 `enable_github_oidc = true`로 바꿔 역할 생성 계획을 검토한다. 공급자 ARN을 생략하면 URL로 조회한다. 역할 생성 후에만 `AWS_DEPLOY_ROLE_ARN`을 등록한다.

배포 작업은 `velog-io/velog-web`의 `main`에서만 실행한다. [GitHub OIDC의 변경 불가능한 ID 형식](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)에 맞춰 IAM에서 소유자와 저장소 ID를 포함한 정확한 브랜치 값을 검사한다. 수동 실행에서 `dry_run`을 켜면 AWS 로그인, 푸시, 배포 없이 빌드만 확인한다. `image_tag`는 현재 커밋으로 빌드할 이미지의 태그이며 생략하면 커밋 SHA를 쓴다. 재사용하지 않는 태그를 권장한다.

`VITE_*`는 **빌드 시점에 공개**된다. Dockerfile의 API 주소 기본값은 운영 환경과 같다. 필요하면 같은 이름의 저장소 변수로 지정하고 다시 빌드한다. 앱이 참조하는 값만 번들에 반영된다. SSR의 `API_*_HOST` 등 런타임 설정은 별도로 맞춘다. 비밀값을 빌드 인수로 전달하지 않는다.

CI가 서비스의 현재 태스크 정의에서 이미지를 교체해 롤링 배포한다. Terraform은 생성 후 `task_definition`과 `desired_count` 변경을 무시한다. CPU, 메모리, 환경 변수 등을 바꾸면 새 정의의 이미지까지 확인하고 해당 리비전을 서비스에 별도로 반영해야 다음 CI 배포에도 유지된다. 자동 확장을 끄면 ECS에서 태스크 수를 관리한다.

운영 서비스가 `velog-web:12`(1 vCPU, 2 GiB)에서 배포될 때는 워크플로가 이미지와 함께 태스크 사양을 2 vCPU, 4 GiB로 변경한다. 이후 리비전에서는 서비스에 설정된 사양을 유지한다.

### 정적 파일 배포

Deploy는 Vite의 `--base`에 `ASSET_BASE_URL`을 전달한다. 로컬 빌드와 별도 인수 없이 빌드한 Docker 이미지는 `/`를 쓴다. 모든 이미지에 `dist/client/assets`가 포함된다.

Cloudflare에서 `static.velcdn.com`을 `canary.velog.io`로 프록시한다. 이 호스트는 `/assets/` 바로 아래 파일의 GET·HEAD만 허용하고 응답에 `Access-Control-Allow-Origin: *`을 붙인다. 새 파일은 첫 요청 시 원본에서 가져온다. 카나리를 종료하기 전에 CDN 원본을 확인한다.

### SSR 캐시 삭제 (선택 사항)

1. 환경별로 `openssl rand -hex 32`를 한 번 실행해 키를 만든다. Redis 사용자에게 `SCAN`과 `DEL` 권한을 부여한다.
2. ECS 태스크에 `CACHE_PURGE_API_KEY`가 필요하다. 키를 Secrets Manager 또는 SSM SecureString에 저장하고 Terraform의 `var.secrets`에 `CACHE_PURGE_API_KEY`를 이름으로, 전체 ARN을 값으로 추가한다. Terraform 상태와 태스크 정의에 평문이 남으므로 `var.environment`에 키 원문을 넣지 않는다.
3. 새 태스크 정의의 이미지를 확인하고 해당 리비전을 ECS 서비스에 반영한다. GitHub Actions의 저장소 Secret `CACHE_PURGE_API_KEY`에는 동일한 키 원문을, Variable `APP_BASE_URL`에는 배포 대상 앱의 HTTPS 기본 주소를 등록한다.
4. 실제 배포에서 롤백 검사까지 통과하면 홈 캐시를 삭제한다. 두 설정 중 하나라도 비어 있으면 안내만 남기고 건너뛴다. `dry_run`에서는 이 단계를 실행하지 않는다.

`terraform.tfvars`의 기존 `secrets` 맵에 다음 항목을 추가한다. 예시 ARN은 실제 ARN으로 바꾼다.

```hcl
secrets = {
  CACHE_PURGE_API_KEY = "arn:aws:ssm:ap-northeast-2:123456789012:parameter/velog/cache-purge-key"
}
```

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

## 자동 확장

카나리에서 증설 시점과 회복 시간을 검증하려면 [스트레스 테스트 설계](canary-stress-test.md)를 참고한다.

기본적으로 태스크 2~10개를 유지한다. 두 AZ에 분산할 수 있도록 태스크 서브넷도 서로 다른 AZ에서 선택한다. 최초 태스크 수는 `desired_count`를 생략하면 `min_capacity`와 같다.

기본 확장 정책은 ECS 서비스 평균 CPU 60%를 목표로 한다. 대기 시간은 증설 60초, 축소 300초다. 같은 부하에서 태스크 수를 늘렸을 때 메모리가 비례해 줄어드는지 확인한 뒤에만 `memory_target`을 지정한다. 요청 수 기반 정책은 부하 테스트로 대상당 분당 처리량을 확인한 뒤 `requests_per_target`을 지정하고 `enable_request_scaling = true`로 켠다. 여러 정책 중 하나라도 증설이 필요하면 늘리고, 모든 정책이 축소에 동의하면 줄인다.

[CloudWatch 경보](terraform/alarms.tf)는 최근 3개의 1분 구간 중 2개 이상에서 다음 기준에 도달하면 ALARM으로 바뀐다. ECS 서비스 메모리 최댓값 80%, 웹 대상 응답 시간 p95 1.5초, ALB 자체 및 웹 대상의 5xx 각각 분당 5건이다. 누락된 구간은 정상으로 처리한다. 경보에는 자동 증설 동작이나 외부 알림 수신처를 연결하지 않는다.

## 비용과 가용성

- 기본 태스크는 2 vCPU, 메모리 4 GiB다. [Graviton ARM64의 Fargate 요금](https://aws.amazon.com/about-aws/whats-new/2021/11/aws-fargate-amazon-ecs-aws-graviton2-processors/)은 같은 사양의 x86보다 약 20% 낮다. 기존 amd64 서비스는 **먼저 ARM64 이미지를 새 태그로 빌드해 게시**한 뒤 `image_tag`와 `cpu_architecture`를 바꾸고 새 리비전을 서비스에 반영한다. 다음 CI 배포 전에 `DOCKER_PLATFORM`도 맞춘다.
- 모든 태스크는 온디맨드 Fargate로 실행한다. 현재 Fargate Spot은 구성하지 않는다. 향후 중단을 허용할 수 있는 워크로드에 한해 비용 절감 방안으로 검토할 수 있다.
- Container Insights는 기본 비활성화하며 로그는 14일 보관한다. ECR은 태그가 있는 최신 이미지 10개를 유지하고 태그가 없는 이미지는 푸시 후 1일이 지나면 만료시킨다.
- 프라이빗 서브넷에서는 NAT Gateway의 시간당·처리량 요금과 ECR API/DKR 및 CloudWatch Logs 인터페이스 엔드포인트의 AZ별 시간당·처리량 요금을 비교한다. S3 게이트웨이 엔드포인트로 이미지 레이어의 NAT 경유 비용을 줄일 수 있다. 외부 API에는 별도 인터넷 출구가 필요하다.

저비용 스테이징에서는 다음 값으로 시작하고 메모리 사용량과 응답 시간을 확인한다. 태스크 1개로는 AZ 장애에 대비할 수 없다.

```hcl
min_capacity = 1
cpu          = 256
memory       = 512
```

## 단계적 전환

1. 운영 DNS를 유지한 채 인증서에 포함된 호스트로 ALB를 점검한다. 아래 명령은 저장소의 Terraform 디렉터리에서 실행한다.
   ```sh
   curl --connect-to "velog.io:443:$(terraform output -raw alb_dns_name):443" https://velog.io/healthz
   ```
2. 필요하면 기존 레코드가 없는 스테이징 도메인에만 `create_dns_record = true`, `route53_zone_id`, `domain_name`을 설정한다. AAAA도 생성하려면 IPv6 지원 서브넷에서 `dualstack = true`로 지정하고 `alb_ingress_cidrs`에 허용할 IPv6 대역을 추가한다.
3. 대상 상태, SSR, 정적 파일, 로그인, 오류율과 로그를 확인한다. 기존 DNS 값을 기록하고 기존 DNS 관리 절차로 velog.io 트래픽을 점진적으로 전환한다. 문제가 생기면 이전 대상으로 되돌린다. ECS 배포 회로 차단기의 자동 롤백은 DNS를 복구하지 않는다.
