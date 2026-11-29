#!/usr/bin/env bash
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
scratch=$(mktemp -d "$repo/tests/deploy/.bootstrap-test.XXXXXX")
trap 'rm -rf "$scratch"' EXIT
export PATH="$scratch:$PATH"
export BOOTSTRAP_SLEEP=0
export GCLOUD_CALLS="$scratch/calls"
project=example-site
export BILLING_ACCOUNT=000000-AAAAAA-BBBBBB
output="$scratch/output"

cat > "$scratch/gcloud" <<'FAKE_GCLOUD'
#!/usr/bin/env bash
set -euo pipefail

printf '%s\n' "$*" >> "$GCLOUD_CALLS"
case "$*" in
  'projects describe '*)
    case $BOOTSTRAP_CASE in
      absent) printf 'ERROR: NOT_FOUND: Project does not exist.\n' >&2; exit 1 ;;
      taken) printf 'ERROR: The caller does not have permission.\n' >&2; exit 1 ;;
      wrong-name) printf 'another-site\tACTIVE\n' ;;
      inactive) printf 'adipatel-me\tDELETE_REQUESTED\n' ;;
      *) printf 'adipatel-me\tACTIVE\n' ;;
    esac
    ;;
  'projects create '*)
    if [[ $BOOTSTRAP_CASE == taken ]]; then
      printf 'ERROR: Project ID %s is already in use.\n' "$3" >&2
      exit 1
    fi
    ;;
  'billing projects describe '*)
    if [[ $BOOTSTRAP_CASE == present ]]; then
      printf 'billingAccounts/000000-AAAAAA-BBBBBB\n'
    fi
    ;;
  'billing projects link '*)
    if [[ $BOOTSTRAP_CASE == billing-error ]]; then
      printf 'RATE_LIMIT_EXCEEDED\n'
      printf 'ERROR: Billing access denied.\n' >&2
      exit 1
    fi
    if [[ $BOOTSTRAP_CASE == billing-retry ]] &&
      [[ $(grep -c '^billing projects link ' "$GCLOUD_CALLS") -eq 1 ]]; then
      printf 'ERROR: RATE_LIMIT_EXCEEDED\n' >&2
      exit 1
    fi
    ;;
  'services list '*)
    if [[ $BOOTSTRAP_CASE == present ]]; then
      printf '%s\n' run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com iam.googleapis.com
    fi
    ;;
  'artifacts repositories list '*)
    if [[ $BOOTSTRAP_CASE == present ]]; then
      printf 'DOCKER\n'
    fi
    ;;
  'iam service-accounts list '*)
    if [[ $BOOTSTRAP_CASE == present ]]; then
      printf 'cloud-build-deployer@example-site.iam.gserviceaccount.com\n'
    fi
    ;;
  'projects get-iam-policy '*)
    if [[ $BOOTSTRAP_CASE == present ]]; then
      printf '%s\n' roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser roles/logging.logWriter roles/storage.admin
    fi
    ;;
  'projects add-iam-policy-binding '*)
    if [[ $BOOTSTRAP_CASE == binding-error ]]; then
      printf 'ERROR: Permission denied.\n' >&2
      exit 1
    fi
    if [[ $BOOTSTRAP_CASE == binding-limit ]] ||
      { [[ $BOOTSTRAP_CASE == binding-retry ]] &&
        [[ $(grep -c '^projects add-iam-policy-binding ' "$GCLOUD_CALLS") -le 2 ]]; }; then
      printf 'ERROR: Service account cloud-build-deployer@%s.iam.gserviceaccount.com does not exist.\n' "$3" >&2
      exit 1
    fi
    ;;
  'services enable '*|'artifacts repositories create '*|'iam service-accounts create '*) ;;
  *) printf 'Unexpected gcloud call: %s\n' "$*" >&2; exit 99 ;;
esac
FAKE_GCLOUD
chmod +x "$scratch/gcloud"

fail() {
  printf 'FAIL %s. %s\n' "$scenario" "$*" >&2
  cat "$output" "$GCLOUD_CALLS" >&2
  exit 1
}

run_case() {
  scenario=$1
  local expected=$2 status=0
  shift 2
  : > "$GCLOUD_CALLS"
  BOOTSTRAP_CASE=$scenario "$repo/deploy/bootstrap.sh" "$@" > "$output" 2>&1 || status=$?
  [[ $status -eq $expected ]] || fail "Expected exit $expected, got $status."
}

expect_count() {
  local pattern=$1 expected=$2 file=${3:-$GCLOUD_CALLS} actual
  actual=$(awk -v pattern="$pattern" '$0 ~ pattern { matches++ } END { print matches + 0 }' "$file")
  [[ $actual -eq $expected ]] || fail "Expected $expected lines matching $pattern, got $actual."
}

expect_output() {
  grep -Fq -- "$1" "$output" || fail "Missing output: $1"
}

run_case absent 0 "$project"
expect_count '^projects describe ' 1
expect_count '^projects create .*--name=adipatel-me ' 1
expect_output "Bootstrap complete for $project."
printf 'ok - creates a missing project\n'

run_case present 0 "$project"
expect_count '^projects describe ' 1
expect_count '^(projects create|billing projects link|services enable|artifacts repositories create|iam service-accounts create|projects add-iam-policy-binding) ' 0
expect_output "Bootstrap complete for $project."
printf 'ok - skips creation and grants for an already configured project\n'

run_case taken 1 "$project"
expect_count '^projects describe ' 1
expect_count '^projects create ' 1
expect_count '^billing projects ' 0
expect_output "If $project is taken, choose an unused project ID and rerun with it."
printf 'ok - prints variant guidance for a taken project ID\n'

for state in wrong-name inactive; do
  run_case "$state" 1 "$project"
  expect_count '^projects describe ' 1
  expect_count '^' 1
  expect_output "Project ID $project is in use. Choose an unused project ID and rerun with it."
done
printf 'ok - rejects projects with a different name or lifecycle state\n'

run_case binding-retry 0 "$project"
expect_count '^iam service-accounts create ' 1
expect_count '^projects add-iam-policy-binding .*--role=roles/run[.]admin ' 3
expect_count '^projects add-iam-policy-binding ' 7
expect_count '^Retrying ' 2 "$output"
expect_output "Bootstrap complete for $project."
printf 'ok - retries the missing service-account binding twice and completes\n'

run_case binding-limit 1 "$project"
expect_count '^projects add-iam-policy-binding ' 5
expect_count '^Retrying ' 4 "$output"
printf 'ok - stops after five binding attempts\n'

run_case binding-error 1 "$project"
expect_count '^projects add-iam-policy-binding ' 1
expect_count '^Retrying ' 0 "$output"
expect_output 'ERROR: Permission denied.'
printf 'ok - fails immediately on other IAM errors\n'

run_case billing-retry 0 "$project"
expect_count '^billing projects link ' 2
expect_count '^Retrying ' 1 "$output"
expect_output "Bootstrap complete for $project."
printf 'ok - retries a rate-limited billing link once and completes\n'

run_case billing-error 1 "$project"
expect_count '^billing projects link ' 1
expect_count '^Retrying ' 0 "$output"
expect_output 'ERROR: Billing access denied.'
printf 'ok - fails immediately on other billing errors, even with the rate-limit code on stdout\n'

run_case dry-run 0 --dry-run "$project"
expect_count '^' 0
expect_output "Dry run for $project."
printf 'ok - dry run makes zero gcloud invocations\n'

BILLING_ACCOUNT= run_case missing-billing 2 "$project" < /dev/null
expect_count '^' 0
expect_output 'Set BILLING_ACCOUNT'
printf 'ok - refuses to run without a billing account\n'
