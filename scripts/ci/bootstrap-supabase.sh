#!/usr/bin/env bash
set -euo pipefail

run_check() {
  jq -n --rawfile query "$1" '{query: $query, read_only: true}' |
    curl --silent --show-error --fail-with-body --proto '=https' --max-time 60 \
      --header "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
      --header 'Content-Type: application/json' --data-binary @- \
      "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/database/query"
}

verify_bootstrap() {
  local after
  after=$(run_check supabase/checks/bootstrap-after.sql) || { printf '%s\n' "$after"; return 1; }
  jq . <<< "$after"
  if ! jq -e 'length == 1 and (.[0].verified == true)' <<< "$after" > /dev/null; then
    echo '::error::La fondation Supabase ne répond pas à tous les contrôles attendus.'
    return 1
  fi
}

if [[ ${1:-} == verify ]]; then
  verify_bootstrap
  exit 0
fi

before=$(run_check supabase/checks/bootstrap-before.sql) || { printf '%s\n' "$before"; exit 1; }
jq . <<< "$before"
if ! jq -e 'length == 1 and (.[0].ready == true)' <<< "$before" > /dev/null; then
  echo '::error::La base ne remplit pas les conditions de la première migration. Aucun changement appliqué.'
  exit 1
fi

bash scripts/ci/rehearse-supabase-bootstrap.sh

plan=$(supabase db push --linked --dry-run 2>&1) || { printf '%s\n' "$plan"; exit 1; }
printf '%s\n' "$plan"
mapfile -t files < <(grep -Eo '[0-9]+_[a-zA-Z0-9_-]+\.sql' <<< "$plan")
if [[ ${#files[@]} != 1 || ${files[0]} != "$INITIAL_MIGRATION" ]]; then
  echo '::error::Le plan doit contenir uniquement la migration initiale attendue.'
  exit 1
fi

supabase db push --linked --yes
verify_bootstrap
