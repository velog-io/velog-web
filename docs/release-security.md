[README](../README.md) / [보안](../SECURITY.md) / 공개 전 점검

# 저장소 공개 전 체크리스트

공개 범위를 바꾸기 전, 코드와 함께 노출되는 과거 기록 및 자동 배포 권한을 검토합니다.
실제 키, 운영 리소스 목록, 검사 원본은 이 문서나 공개 이슈에 기록하지 않습니다.

## 1. 공개할 파일과 이력

- [ ] 로컬과 원격의 브랜치, 태그, 열린 PR을 비교합니다. 공개 대상에서 분리한 로컬 브랜치는 원격에 올리지 않습니다.
- [ ] 커밋 작성자 이메일, 내부 문서, 테스트 데이터, 도메인, 외부 자산의 공개 범위와 라이선스를 확인합니다. 파일을 지운 뒤에도 기존 커밋에는 내용이 남습니다.
- [ ] 추적 중이거나 새로 추가할 파일에 환경 파일, 개인 키, HAR, 운영 DB, 로그, Terraform 상태·계획과 로컬 실험 결과가 없는지 확인합니다.
- [ ] [Gitleaks](https://github.com/gitleaks/gitleaks) 8.30 이상으로 전체 로컬 참조와 공개 후보 파일을 검사하고, 잠금 파일의 의존성 권고도 확인합니다.

저장소 루트에서 실행하세요. 아래 명령은 삭제한 파일을 제외하고, Git이 무시하지 않는 새 파일도 임시 폴더로 복사합니다. `bun audit`은 의존성 이름과 버전을 npm 레지스트리에 전송합니다.

```sh
git status --short --branch
git branch -a
git tag
git rev-parse --is-shallow-repository
git diff --cached --check
gitleaks git --redact --log-opts=--all .
(
  set -eu
  snapshot=$(mktemp -d)
  trap 'rm -rf -- "$snapshot"' EXIT
  git ls-files -co --exclude-standard -z | while IFS= read -r -d '' file; do
    if [ -f "$file" ]; then printf '%s\0' "$file"; fi
  done | rsync -a --from0 --files-from=- ./ "$snapshot/"
  gitleaks dir --redact "$snapshot"
)
bun audit
```

이력 검사는 로컬에서 접근할 수 있는 커밋만 대상으로 합니다. 얕은 복제본이라면 전체 이력을 가져온 뒤 검사하세요. 자동 검사에서 경고가 없어도 개인 연락처나 내부 운영 정보의 공개 여부는 직접 판단해야 합니다.

## 2. 저장소와 배포 권한

- [ ] [GitHub 공개 전환 안내](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility#making-a-repository-public)에 따라 과거 Actions 로그, 빌드 기록, PR 본문과 댓글을 검토합니다. 공유 캐시에 비밀값과 비공개 데이터가 없는지도 확인합니다.
- [ ] `main` 푸시가 [운영 배포](../.github/workflows/deploy.yml)를 시작합니다. 가능하면 공개 전에, 플랜상 제한이 있으면 전환 직후에 직접 푸시·강제 푸시·삭제를 제한하고 PR 승인과 CI 통과를 요구합니다.
- [ ] 외부 기여자의 워크플로 실행 승인 정책을 확인합니다. PR 검증은 읽기 전용으로 유지하고 배포 권한, 운영 비밀값, 자체 호스팅 러너를 제공하지 않습니다.
- [ ] [Actions 보안 가이드](https://docs.github.com/en/actions/reference/security/secure-use)에 따라 외부 액션은 검증한 커밋 SHA로 고정합니다. 업데이트할 때 소유자와 변경 내용을 검토합니다.
- [ ] GitHub OIDC의 저장소·브랜치 조건과 AWS 역할 권한을 실제 배포 환경에서 확인합니다. [AWS 계정 ID](https://docs.aws.amazon.com/accounts/latest/reference/manage-acct-identifiers.html)와 [ARN](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference-arns.html)은 리소스 식별자입니다. 식별자만 노출됐다면 키를 교체할 필요는 없습니다.
- [ ] 저장소에서 사용할 수 있는 Dependabot 알림, Secret scanning, Push protection, 비공개 취약점 보고 기능을 확인합니다. [제보 경로](../SECURITY.md)가 실제로 수신 가능한지도 점검합니다.

## 3. 빌드 검증과 사고 대응

- [ ] [로컬 검증](development.md#테스트와-빌드)과 `docker build .`를 실행합니다. `dist/client`, `public`, 컨테이너에 서버 키, 로컬 설정, 의도하지 않은 소스 맵이 없는지 확인합니다.
- [ ] 인증 쿠키가 있는 요청, 비공개 글, 임시 글이 공유 캐시에 저장되지 않는지 확인합니다. 게이트와 캐시 순서는 [요청 흐름도](architecture.md)를 참고합니다.
- [ ] 유효한 비밀값이 발견되면 공개를 보류합니다. 발급처에서 폐기·교체하고 사용 기록을 확인한 뒤 노출된 로그·빌드 기록·[Git 이력](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)을 정리합니다. 이력을 다시 쓰기 전에는 협업자와 일정을 조율합니다.
