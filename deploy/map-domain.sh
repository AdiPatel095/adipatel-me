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
  printf 'Usage: DNS_PROJECT=<project-id> DNS_ZONE=<zone> %s <project-id> [--dry-run]\n' "$0" >&2
  exit 2
fi
if [[ -z ${DNS_PROJECT:-} || -z ${DNS_ZONE:-} ]]; then
  printf 'Set DNS_PROJECT and DNS_ZONE to the Cloud DNS project and managed zone for adipatel.me.\n' >&2
  exit 2
fi

project=$1
region=us-central1
service=adipatel-me
apex=adipatel.me
dns_project=$DNS_PROJECT
dns_zone=$DNS_ZONE
ttl=300

run() {
  printf '  %q' "$@" >&2
  printf '\n' >&2
  if [[ $dry_run == false ]]; then
    "$@"
  fi
}

if [[ $dry_run == true ]]; then
  printf 'Dry run for %s. Check domain ownership, then create missing mappings and DNS record sets.\n' "$project"
fi

verified=$(run gcloud domains list-user-verified --project="$project" --format='value(id)')
if [[ $dry_run == false && $'\n'"$verified"$'\n' != *$'\n'"$apex"$'\n'* ]]; then
  printf '%s is absent from the verified domains for the active Google account.\n' "$apex" >&2
  printf 'Run gcloud domains verify %s, finish verification in Search Console, and rerun this script.\n' "$apex" >&2
  exit 1
fi

created=0
existing=0
for domain in "$apex" "www.$apex"; do
  mapped_service=$(run gcloud beta run domain-mappings list --project="$project" --region="$region" \
    --filter="metadata.name=$domain" --format='value(spec.routeName)')
  if [[ -z $mapped_service ]]; then
    run gcloud beta run domain-mappings create --domain="$domain" --service="$service" --project="$project" --region="$region" --quiet
  elif [[ $mapped_service != "$service" ]]; then
    printf 'Domain %s already maps to service %s.\n' "$domain" "$mapped_service" >&2
    exit 1
  fi

  mapping=$(run gcloud beta run domain-mappings describe --domain="$domain" --project="$project" --region="$region" --format=json)
  if [[ $dry_run == true ]]; then
    printf 'Read status.resourceRecords for %s. Check A, AAAA and CNAME sets in %s/%s and create missing sets with TTL %s.\n' \
      "$domain" "$dns_project" "$dns_zone" "$ttl"
    continue
  fi

  records=$(jq -r --arg apex "$apex" --arg domain "$domain" '
    [.status.resourceRecords[]?
      | select(.type == "A" or .type == "AAAA" or .type == "CNAME")
      | (.name // "" | ascii_downcase | rtrimstr(".")) as $name
      | .name = (if $name == "" or $name == "@" then $domain
                 elif $name == "www" then "www." + $apex
                 else $name end)
      | if .name != $domain or (.rrdata | type) != "string" or .rrdata == ""
        then error("Unexpected Cloud Run DNS record for " + $domain)
        else . end]
    | group_by([.name, .type])[]
    | [.[0].name + ".", .[0].type, (map(.rrdata) | unique | join(","))]
    | @tsv
  ' <<< "$mapping")
  if [[ -z $records ]]; then
    printf 'Cloud Run has no A, AAAA or CNAME records for %s yet. Rerun when the mapping reports them.\n' "$domain" >&2
    exit 1
  fi

  while IFS=$'\t' read -r name type values; do
    found=$(run gcloud dns record-sets list --project="$dns_project" --zone="$dns_zone" --name="$name" --type="$type" --format='value(name)')
    if [[ -n $found ]]; then
      printf 'Found existing record set %s %s. Skipping it.\n' "$name" "$type"
      ((++existing))
    else
      run gcloud dns record-sets create "$name" --project="$dns_project" --zone="$dns_zone" --type="$type" --ttl="$ttl" --rrdatas="$values" --quiet
      ((++created))
    fi
  done <<< "$records"
done

if [[ $dry_run == false ]]; then
  printf 'Mapped %s and www.%s to %s. Created %d DNS record sets and skipped %d existing sets in %s/%s.\n' \
    "$apex" "$apex" "$service" "$created" "$existing" "$dns_project" "$dns_zone"
fi
