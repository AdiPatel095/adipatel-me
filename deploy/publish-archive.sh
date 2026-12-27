#!/usr/bin/env bash
# Runs in a disposable checkout, after the read-only job validates the site.
set -euo pipefail

id=$1
source_dir=$2
[[ "$id" =~ ^preserved-[0-9a-f]{20}$ ]] || { echo "Invalid edition ID" >&2; exit 1; }
target="web/hall/editions/$id"
digest=$(sed -n '3p' "$source_dir/archive.txt")
[[ "$digest" =~ ^[0-9a-f]{64}$ && "preserved-${digest:0:20}" == "$id" ]]
[[ -f "$source_dir/index.html" && -f "$source_dir/cover.webp" ]]
[[ -z "$(find "$source_dir" \( -type l -o -name '.*' -o -name '*.rs' -o -name '*.ts' \) -print -quit)" ]]
[[ -z "$(git status --porcelain)" ]] || { echo "Expected a clean checkout" >&2; exit 1; }

# Each attempt starts from the latest main so two overlapping design pushes
# can both be archived. A racing push is rejected by ordinary Git fast-forward
# rules. Never force a push or replace an existing edition.
for attempt in 1 2 3 4 5; do
  git fetch --no-tags origin refs/heads/main
  git switch --detach FETCH_HEAD
  if [[ -e "$target" ]]; then
    [[ -f "$target/index.html" && -f "$target/cover.webp" && "$digest" == "$(sed -n '3p' "$target/archive.txt")" ]] ||
      { echo "Incomplete or conflicting edition $id" >&2; exit 1; }
    echo "$id already preserved"
    exit 0
  fi
  cp -R "$source_dir" "$target"
  git add -- "$target"
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m "Preserve $id in Historical Hall" -- "$target"
  if git push origin HEAD:refs/heads/main; then exit 0; fi
  echo "Retrying after push attempt $attempt" >&2
done
exit 1
