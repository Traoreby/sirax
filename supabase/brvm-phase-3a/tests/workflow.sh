#!/usr/bin/env bash
set -euo pipefail
source scripts/ci/brvm-release.sh

expect_rejected() {
  if ( "$@" ) > /dev/null 2>&1; then
    printf 'Expected rejection from %s\n' "$1" >&2
    exit 1
  fi
}

pending='   Local          | Remote         | Time (UTC)
   20261203000000 | 20261203000000 | 2026-12-03
   20261207090000 |                | 2026-12-07'
installed='│ Local          │ Remote         │ Time (UTC) │
│ 20261203000000 │ 20261203000000 │ 2026-12-03 │
│ 20261207090000 │ 20261207090000 │ 2026-12-07 │'
require_remote_version "$pending" 20261203000000
expect_rejected require_remote_version "$pending" "$BRVM_VERSION"
require_remote_version "$installed" "$BRVM_VERSION"
expect_rejected require_remote_version 'Unrecognized CLI output' "$BRVM_VERSION"

require_brvm_only_plan $'Would push these migrations:\n • 20261207090000_brvm_admin.sql'
expect_rejected require_brvm_only_plan $'Would push these migrations:\n • 20261206000000_another.sql\n • 20261207090000_brvm_admin.sql'
expect_rejected require_brvm_only_plan $'Would push these migrations:\n • 1_another.sql\n • 20261207090000_brvm_admin.sql'
expect_rejected require_brvm_only_plan 'Remote database is up to date.'
require_safe_ordinary_plan $'Would push these migrations:\n • 20261206000000_another.sql'
expect_rejected require_safe_ordinary_plan $'Would push these migrations:\n • 20261207090000_brvm_admin.sql\n • 20261201000000_earlier.sql'
expect_rejected require_safe_ordinary_plan $'Would push these migrations:\n • 20261208000000_later.sql'
expect_rejected require_safe_ordinary_plan $'Would push these migrations:\n • 1_another.sql\n • 20261206000000_earlier.sql'

layout=$(jq -n '
  [{
    schema_owner: "postgres", schema_exposed: false,
    brvm_roles: (["sirax_brvm_admin_api","sirax_brvm_admin_edge"] | map({
      role: ., login: false, bypass_rls: false, inherit: false, auth_usage: false,
      schema_create: false, private_usage: false
    })),
    brvm_tables: (["audit_events","memberships"] | map({
      table: ., owner: "postgres", rls: true, force_rls: true, edge_has_any_access: false
    })),
    brvm_policies: ([
      ["audit_events","brvm_audit_append","INSERT"], ["audit_events","brvm_audit_read","SELECT"],
      ["memberships","brvm_memberships_api","ALL"]
    ] | map({table: .[0], policy: .[1], command: .[2], roles: ["sirax_brvm_admin_api"]})),
    brvm_functions: (["confirmed_user","operate_membership","record_membership","sirax_brvm_admin_command","valid_session"] | map({
      function: ., owner: (if . == "operate_membership" or . == "sirax_brvm_admin_command"
      then "sirax_brvm_admin_api" else "postgres" end),
      security_definer: (. != "record_membership"), settings: ["search_path=pg_catalog"],
      public_execute: false, anon_execute: false, authenticated_execute: false, service_execute: false,
      edge_execute: (. == "sirax_brvm_admin_command")
    }))
  }]
')
brvm_read_only() { printf '%s\n' "$layout"; }
require_brvm_layout schema
expect_rejected require_brvm_layout edge
layout=$(jq '.[0].brvm_roles[1].login = true' <<< "$layout")
require_brvm_layout edge
require_brvm_layout installed
installed_layout=$layout
layout=$(jq '.[0].brvm_functions[0].public_execute = true' <<< "$layout")
expect_rejected require_brvm_layout edge

healthy='[{"query_role":"supabase_read_only_user","migration_role":"postgres","migration_role_can_login":true,
  "server_version_num":170012,"postgres_16_or_newer":true,
  "can_create_role":true,"can_create_schema":true,"can_access_auth":true,
  "no_candidate_objects":true,"candidate_objects":[],"missing_auth_columns_or_privileges":[]}]'
fixture_history='[{"version":"20261203000000"}]'
fixture_preflight=$healthy
brvm_read_only() {
  case "$1" in
    */migration-history-readonly.sql) printf '%s\n' "$fixture_history" ;;
    */preflight-readonly.sql) printf '%s\n' "$fixture_preflight" ;;
    */verify-installed-readonly.sql) printf '%s\n' "$installed_layout" ;;
    *) return 2 ;;
  esac
}
inspect_brvm_schema > /dev/null
fixture_preflight=$(jq '.[0].no_candidate_objects = false | .[0].candidate_objects = ["schema sirax_brvm_admin"] |
  .[0].unexpected = "do-not-print"' <<< "$healthy")
if report=$( (inspect_brvm_schema) 2>&1); then
  fail 'Le préflight a accepté une collision.'
fi
[[ $report == *'"candidate_objects":["schema sirax_brvm_admin"]'* && $report != *do-not-print* ]]
fixture_preflight=$(jq '.[0].can_create_role = false' <<< "$healthy")
expect_rejected inspect_brvm_schema
fixture_preflight=$(jq '.[0].migration_role_can_login = false' <<< "$healthy")
expect_rejected inspect_brvm_schema
fixture_preflight=$(jq '.[0].missing_auth_columns_or_privileges = ["sessions.factor_id"]' <<< "$healthy")
expect_rejected inspect_brvm_schema
expect_rejected require_clear_brvm_preflight '{"unexpected":"payload"}'
fixture_history='[{"version":"20261207090000"}]'
inspect_brvm_schema > /dev/null

verify_target_on_push() {
  export GITHUB_EVENT_NAME=push GITHUB_REPOSITORY=Traoreby/sirax GITHUB_REF=refs/heads/main
  export SUPABASE_PROJECT_REF=ntonjvdvgrmqbzlcrlqy GITHUB_SHA=fixture
  verify_brvm_target
}
verify_wrong_target() {
  export GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=Traoreby/sirax GITHUB_REF=refs/heads/main
  export SUPABASE_PROJECT_REF=abcdefghijklmnopqrst GITHUB_SHA=fixture
  verify_brvm_target
}
expect_rejected verify_target_on_push
expect_rejected verify_wrong_target

test_dispatch() (
  local mode output
  export GITHUB_EVENT_NAME=workflow_dispatch
  export GITHUB_EVENT_PATH
  GITHUB_EVENT_PATH=$(mktemp)
  trap 'rm -f -- "$GITHUB_EVENT_PATH"' EXIT
  export SUPABASE_ACCESS_TOKEN=offline-fixture SUPABASE_DB_PASSWORD=offline-fixture
  export BOOTSTRAP_REQUESTED=false
  local BRVM_REQUESTED_MODE

  verify_brvm_target() { :; }
  inspect_brvm_schema() { printf 'operation=preflight\n'; }
  apply_brvm_schema() { printf 'operation=schema\n'; }
  deploy_brvm_edge() { printf 'operation=edge\n'; }

  for mode in preflight schema edge; do
    BRVM_REQUESTED_MODE=$mode
    jq -n --arg mode "$mode" '{inputs:{livraison_brvm:$mode,initialiser_production:"false"}}' > "$GITHUB_EVENT_PATH"
    output=$(run_brvm_release "$mode")
    [[ $output == "BRVM : mode demandé=$mode, mode exécuté=$mode, initialiser_production=false"$'\n'"operation=$mode" ]]
  done

  BRVM_REQUESTED_MODE=schema
  printf '%s\n' '{"inputs":{"livraison_brvm":"schema","initialiser_production":false}}' > "$GITHUB_EVENT_PATH"
  expect_rejected run_brvm_release preflight
  expect_rejected run_brvm_release edge
  expect_rejected run_brvm_release
  expect_rejected run_brvm_release schema edge
  expect_rejected run_brvm_release invalid
  expect_rejected env BRVM_REQUESTED_MODE= bash scripts/ci/brvm-release.sh schema
  expect_rejected env BRVM_REQUESTED_MODE=invalid bash scripts/ci/brvm-release.sh schema
  if output=$( (run_brvm_release preflight) 2>&1); then
    fail 'Un mode différent du dispatch a été accepté.'
  fi
  [[ $output == *'diffère du mode demandé'* && $output != *'operation='* ]]

  printf '%s\n' '{"inputs":{"livraison_brvm":"edge","initialiser_production":"false"}}' > "$GITHUB_EVENT_PATH"
  expect_rejected validate_dispatch_inputs
  printf '%s\n' '{"inputs":{"livraison_brvm":"schema","initialiser_production":"true"}}' > "$GITHUB_EVENT_PATH"
  expect_rejected validate_dispatch_inputs
  BOOTSTRAP_REQUESTED=true
  expect_rejected run_brvm_release schema
  BOOTSTRAP_REQUESTED=false
  printf '%s\n' '{"inputs":{"livraison_brvm":"schema"}}' > "$GITHUB_EVENT_PATH"
  expect_rejected validate_dispatch_inputs
  printf '%s\n' '{"inputs":{"initialiser_production":false}}' > "$GITHUB_EVENT_PATH"
  expect_rejected validate_dispatch_inputs
  printf '%s\n' '{"inputs":{"livraison_brvm":"schema","initialiser_production":"invalid"}}' > "$GITHUB_EVENT_PATH"
  expect_rejected validate_dispatch_inputs

  BRVM_REQUESTED_MODE=aucune
  for BOOTSTRAP_REQUESTED in false true; do
    jq -n --arg bootstrap "$BOOTSTRAP_REQUESTED" '{inputs:{livraison_brvm:"aucune",initialiser_production:$bootstrap}}' > "$GITHUB_EVENT_PATH"
    validate_dispatch_inputs
    expect_rejected run_brvm_release aucune
  done
)

test_dispatch

complete='[{"name":"SIRAX_BRVM_DATABASE_URL"},{"name":"SIRAX_BRVM_PRODUCTION_REF"}]'
require_brvm_secrets <<< "$complete"
expect_rejected require_brvm_secrets <<< '[{"name":"SIRAX_BRVM_DATABASE_URL"}]'
expect_rejected require_brvm_secrets <<< '{}'

before='[{"slug":"virtual-wallet","version":4,"status":"ACTIVE","verify_jwt":true}]'
after='[{"slug":"brvm-admin","version":1,"status":"ACTIVE","verify_jwt":true},{"slug":"virtual-wallet","version":4,"status":"ACTIVE","verify_jwt":true}]'
changed='[{"slug":"virtual-wallet","version":5,"status":"ACTIVE","verify_jwt":true}]'
[[ $(historical_functions <<< "$before") == "$(historical_functions <<< "$after")" ]]
[[ $(historical_functions <<< "$before") != "$(historical_functions <<< "$changed")" ]]

printf '%s\n' 'Contrôles locaux workflow BRVM réussis. Aucun appel réseau.'
