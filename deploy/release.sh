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
  printf 'Usage: %s <project-id> [--dry-run]\n' "$0" >&2
  exit 2
fi

project=$1
region=us-central1
repository=site
service=adipatel-me
account="projects/$project/serviceAccounts/cloud-build-deployer@$project.iam.gserviceaccount.com"
repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)

if [[ $dry_run == true ]]; then
  printf 'Dry run for %s.\n' "$project"
fi
printf 'Check the Git working tree at %s.\n' "$repo_dir"
status=$(git -C "$repo_dir" status --porcelain --untracked-files=all)
if [[ -n $status ]]; then
  printf 'Release requires a clean Git working tree.\n%s\n' "$status" >&2
  exit 1
fi
tag=$(git -C "$repo_dir" rev-parse --short HEAD)

run() {
  printf '  %q' "$@" >&2
  printf '\n' >&2
  if [[ $dry_run == false ]]; then
    "$@"
  fi
}

printf 'Stage commit %s in a temporary source directory.\n' "$tag"
if [[ $dry_run == true ]]; then
  source_dir='<temporary-source-directory>'
else
  source_dir=$(mktemp -d)
  trap 'rm -rf -- "$source_dir"' EXIT
  git -C "$repo_dir" archive "$tag" | tar -xf - -C "$source_dir"
fi

run gcloud builds submit "$source_dir" --project="$project" --config="$source_dir/cloudbuild.yaml" --suppress-logs \
  --service-account="$account" --substitutions="_REGION=$region,_REPOSITORY=$repository,_SERVICE=$service,_TAG=$tag"

service_url=$(run gcloud run services describe "$service" --project="$project" --region="$region" --format='value(status.url)')
if [[ $dry_run == false ]]; then
  if [[ -z $service_url ]]; then
    printf 'Cloud Run returned no URL for %s.\n' "$service" >&2
    exit 1
  fi
  printf 'Service URL %s\n' "$service_url"
fi
