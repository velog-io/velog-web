# velog-web Fargate 배포

## 준비

Terraform 1.10 이상, 버전 관리가 켜진 전용 S3 상태 경로, 같은 리전의 VPC와 ACM 인증서, 서로 다른 AZ에 있는 퍼블릭 서브넷 2개 이상과 태스크용 서브넷을 준비한다. 프라이빗 서브넷에서 ECR, S3, 로그, 비밀 저장소와 외부 API에 접근할 수 있어야 한다(NAT 등). GitHub 배포에는 계정에 등록된 GitHub OIDC 공급자가 필요하다.

기존 VPC, 서브넷, 인증서, 호스팅 영역과 OIDC 공급자는 참조만 한다. 기존 서비스와 겹치지 않는 `name_prefix`와 **비어 있는 상태 키**를 사용한다. DNS 생성은 기본적으로 꺼져 있다. 켜더라도 기존 레코드를 덮어쓰지 않는다.

```sh
cd infra/terraform
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
```

- `backend.hcl`에 버킷과 리전을 지정하고 전용 키, 암호화, S3 잠금을 확인한다.
- `terraform.tfvars`에 배포 리전, VPC, 서브넷, 인증서 ARN, GitHub 저장소(owner/repo)와 브랜치를 입력한다. OIDC 공급자 ARN을 생략하면 URL로 조회한다.
- `environment`에는 공개 설정만, `secrets`에는 환경 변수 이름과 SSM 또는 Secrets Manager 전체 ARN만 넣는다. 고객 관리형 KMS 키는 별도 복호화 권한이 필요하다. 로컬 설정과 계획 파일은 커밋하지 않는다.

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

승인된 빌드 환경에서 저장소 루트를 컨텍스트로 `linux/amd64` 이미지를 빌드하고 위 ECR 주소에 `image_tag`와 같은 태그로 게시한다(기본 latest). 첫 배포에는 롤백할 이전 버전이 없으므로 이미지가 준비된 뒤 진행한다.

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
| AWS_REGION | aws_region 입력값 |
| AWS_DEPLOY_ROLE_ARN | deploy_role_arn |
| ECR_REPOSITORY | ecr_repository (이름만) |
| ECS_CLUSTER | cluster_name |
| ECS_SERVICE | service_name |
| ECS_CONTAINER_NAME | container_name |
| ECS_TASK_DEFINITION_FAMILY | task_family |

기본 브랜치는 main이다. 다른 브랜치를 쓰면 워크플로 트리거와 OIDC 신뢰 조건을 함께 맞춘다. 수동 실행에서 `dry_run`을 켜면 AWS 로그인, 푸시, 배포 없이 빌드만 확인한다. `image_tag`는 현재 커밋으로 빌드할 이미지의 태그이며 생략하면 커밋 SHA를 쓴다. 재사용하지 않는 태그를 권장한다.

`VITE_*`는 **빌드 시점에 공개**된다. Dockerfile의 API 주소 기본값은 운영 환경과 같다. 필요하면 같은 이름의 저장소 변수로 지정하고 다시 빌드한다. 앱이 참조하는 값만 번들에 반영된다. SSR의 `API_*_HOST` 등 런타임 설정은 별도로 맞춘다. 비밀값을 빌드 인수로 전달하지 않는다.

CI가 서비스의 현재 태스크 정의에서 이미지를 교체해 롤링 배포한다. Terraform은 생성 후 `task_definition`과 `desired_count` 변경을 무시한다. CPU, 메모리, 환경 변수 등을 바꾸면 새 정의의 이미지까지 확인하고 해당 리비전을 서비스에 별도로 반영해야 다음 CI 배포에도 유지된다. 자동 확장을 끄면 ECS에서 태스크 수를 관리한다.

## 자동 확장

기본적으로 태스크 2~10개를 유지한다. 두 AZ에 분산할 수 있도록 태스크 서브넷도 서로 다른 AZ에서 선택한다. 최초 태스크 수는 `desired_count`를 생략하면 `min_capacity`와 같다.

평균 CPU 65%, 평균 메모리 75%, ALB 대상당 분당 요청 1,000건을 목표로 한다. 한 정책이라도 증설이 필요하면 늘리고, 모든 정책이 축소에 동의하면 줄인다. 대기 시간은 증설 60초, 축소 300초다. 부하 테스트로 `requests_per_target`을 조정하거나 `enable_request_scaling = false`로 요청 수 정책만 끌 수 있다.

## 단계적 전환

1. 운영 DNS를 유지한 채 인증서에 포함된 호스트로 ALB를 점검한다. 아래 명령은 저장소의 Terraform 디렉터리에서 실행한다.
   ```sh
   curl --connect-to "velog.io:443:$(terraform output -raw alb_dns_name):443" https://velog.io/healthz
   ```
2. 필요하면 기존 레코드가 없는 스테이징 도메인에만 `create_dns_record = true`, `route53_zone_id`, `domain_name`을 설정한다. AAAA도 생성하려면 IPv6 지원 서브넷에서 `dualstack = true`로 지정하고 `alb_ingress_cidrs`에 허용할 IPv6 대역을 추가한다.
3. 대상 상태, SSR, 정적 파일, 로그인, 오류율과 로그를 확인한다. 기존 DNS 값을 기록하고 기존 DNS 관리 절차로 velog.io 트래픽을 점진적으로 전환한다. 문제가 생기면 이전 대상으로 되돌린다. ECS 배포 회로 차단기의 자동 롤백은 DNS를 복구하지 않는다.
