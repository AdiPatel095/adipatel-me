#!/usr/bin/env bash
set -euo pipefail

dry_run=false
if [[ "${1:-}" == --dry-run ]]; then
  dry_run=true
  shift
elif [[ "${!#}" == --dry-run ]]; then
  dry_run=true
  set -- "${@:1:$#-1}"
fi
if [[ $# -ne 1 || ! "$1" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]]; then
  printf 'Usage: BILLING_ACCOUNT=<billing-account-id> %s <project-id> [--dry-run]\n' "$0" >&2
  exit 2
fi
if [[ ! "${BILLING_ACCOUNT:-}" =~ ^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$ ]]; then
  printf 'Set BILLING_ACCOUNT to the billing account ID (XXXXXX-XXXXXX-XXXXXX). It is not stored in the repository.\n' >&2
  exit 2
fi

project=$1
display_name=adipatel-me
billing_account=$BILLING_ACCOUNT
region=us-central1
repository=site
account=cloud-build-deployer
email="$account@$project.iam.gserviceaccount.com"
member="serviceAccount:$email"
apis=(run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com iam.googleapis.com)
roles=(roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser roles/logging.logWriter roles/storage.admin)

print_command() {
  printf '  %q' "$@" >&2
  printf '\n' >&2
}

run() {
  print_command "$@"
  if [[ $dry_run == false ]]; then
    "$@"
  fi
}

run_with_retry() {
  local pattern=$1 max_attempts=$2 delay=$3
  shift 3
  local attempt=1 errors status wait_seconds
  while true; do
    print_command "$@"
    if [[ $dry_run == true ]]; then
      return 0
    fi

    # Capture stderr for matching while passing stdout through unchanged.
    status=0
    errors=$("$@" 2>&1 >&3) || status=$?
    if [[ -n $errors ]]; then
      printf '%s\n' "$errors" >&2
    fi
    if [[ $status -eq 0 || $attempt -ge $max_attempts || ! $errors =~ $pattern ]]; then
      return "$status"
    fi

    attempt=$((attempt + 1))
    wait_seconds=${BOOTSTRAP_SLEEP:-$delay}
    printf 'Retrying in %s seconds (attempt %s of %s).\n' "$wait_seconds" "$attempt" "$max_attempts" >&2
    sleep "$wait_seconds"
    delay=$((delay * 2))
  done
} 3>&1

if [[ $dry_run == true ]]; then
  printf 'Dry run for %s. Creation and grants are conditional on the resource or binding being absent.\n' "$project"
fi

if project_info=$(run gcloud projects describe "$project" --format='value(name,lifecycleState)') && [[ $dry_run == false ]]; then
  if [[ $project_info != "$display_name"$'\t'ACTIVE ]]; then
    printf 'Project ID %s is in use. Choose an unused project ID and rerun with it.\n' "$project" >&2
    exit 1
  fi
elif ! run gcloud projects create "$project" --name="$display_name" --quiet; then
  printf 'If %s is taken, choose an unused project ID and rerun with it.\n' "$project" >&2
  exit 1
fi

linked_account=$(run gcloud billing projects describe "$project" --format='value(billingAccountName)')
if [[ -z $linked_account ]]; then
  run_with_retry 'RATE_LIMIT_EXCEEDED' 2 10 \
    gcloud billing projects link "$project" --billing-account="$billing_account" --quiet
elif [[ $linked_account != "billingAccounts/$billing_account" ]]; then
  printf 'Project %s uses %s. The portfolio requires billing account %s.\n' "$project" "$linked_account" "$billing_account" >&2
  exit 1
fi

enabled=$(run gcloud services list --enabled --project="$project" --format='value(config.name)')
for api in "${apis[@]}"; do
  if [[ $'\n'"$enabled"$'\n' != *$'\n'"$api"$'\n'* ]]; then
    run gcloud services enable "$api" --project="$project" --quiet
  fi
done

repo_format=$(run gcloud artifacts repositories list --project="$project" --location="$region" \
  --filter="name=\"projects/$project/locations/$region/repositories/$repository\"" --format='value(format)')
if [[ -z $repo_format ]]; then
  run gcloud artifacts repositories create "$repository" --project="$project" --location="$region" --repository-format=docker --quiet
elif [[ $repo_format != DOCKER ]]; then
  printf 'Repository %s in %s has format %s. The portfolio requires Docker format.\n' "$repository" "$region" "$repo_format" >&2
  exit 1
fi

existing_account=$(run gcloud iam service-accounts list --project="$project" --filter="email=$email" --format='value(email)')
if [[ -z $existing_account ]]; then
  run gcloud iam service-accounts create "$account" --project="$project" --display-name='Cloud Build deployer' --quiet
fi

granted=$(run gcloud projects get-iam-policy "$project" --flatten='bindings[].members' \
  --filter="bindings.members=$member AND NOT bindings.condition.expression:*" --format='value(bindings.role)')
for role in "${roles[@]}"; do
  if [[ $'\n'"$granted"$'\n' != *$'\n'"$role"$'\n'* ]]; then
    run_with_retry '[Ss]ervice account [^[:cntrl:]]+ does not exist' 5 2 \
      gcloud projects add-iam-policy-binding "$project" --member="$member" --role="$role" --condition=None --quiet
  fi
done

if [[ $dry_run == false ]]; then
  printf 'Bootstrap complete for %s.\n' "$project"
fi
