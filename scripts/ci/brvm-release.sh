#!/usr/bin/env bash
set -euo pipefail

BRVM_VERSION=20261207090000
BRVM_MIGRATION=${BRVM_VERSION}_brvm_admin.sql
BRVM_FUNCTION=brvm-admin

fail() {
  printf '::error::%s\n' "$1" >&2
  exit 1
}

validate_dispatch_inputs() {
  local mode=${BRVM_REQUESTED_MODE:-} bootstrap=${BOOTSTRAP_REQUESTED:-} event_mode event_bootstrap
  [[ ${GITHUB_EVENT_NAME:-} == workflow_dispatch && -r ${GITHUB_EVENT_PATH:-} ]] ||
    fail 'Le payload workflow_dispatch est requis.'
  case "$mode" in
    aucune|preflight|schema|edge) ;;
    *) fail 'Input livraison_brvm manquant ou invalide.' ;;
  esac
  [[ $bootstrap == true || $bootstrap == false ]] ||
    fail 'Input initialiser_production manquant ou invalide.'
  event_mode=$(jq -er '.inputs.livraison_brvm | strings' "$GITHUB_EVENT_PATH") ||
    fail 'Input livraison_brvm absent du payload GitHub.'
  event_bootstrap=$(jq -er '.inputs.initialiser_production | select(type == "boolean" or type == "string") | tostring' "$GITHUB_EVENT_PATH") ||
    fail 'Input initialiser_production absent du payload GitHub.'
  [[ $mode == "$event_mode" && $bootstrap == "$event_bootstrap" ]] ||
    fail 'Divergence entre le payload GitHub et les inputs du workflow.'
  [[ $bootstrap == false || $mode == aucune ]] ||
    fail 'Choisir soit l’initialisation historique, soit une livraison BRVM.'
}

migration_in_remote_history() {
  local history=$1 version=$2
  sed 's/│/|/g; s/`//g' <<< "$history" | awk -F '|' -v version="$version" '
    NF >= 3 {
      offset = $1 ~ /^[[:space:]]*$/ && NF > 3 ? 1 : 0
      local_column = $(1 + offset); remote_column = $(2 + offset)
      gsub(/[[:space:]]/, "", local_column); gsub(/[[:space:]]/, "", remote_column)
      if (local_column == "Local" && remote_column == "Remote") header = 1
      if (remote_column == version) found = 1
    }
    END { if (!header) exit 2; exit !found }
  '
}

require_remote_version() {
  migration_in_remote_history "$1" "$2" ||
    fail "L’historique distant ne confirme pas la version $2."
}

require_safe_ordinary_plan() {
  local plan=$1 file
  local files=()
  mapfile -t files < <(grep -Eo '[0-9]+_[^[:space:]]+\.sql' <<< "$plan")
  [[ ${#files[@]} -gt 0 ]] || fail 'Le plan de migrations en attente est illisible.'
  for file in "${files[@]}"; do
    [[ ${file%%_*} =~ ^[0-9]{14}$ && ${file%%_*} < $BRVM_VERSION ]] ||
      fail 'Une migration atteint ou dépasse la version BRVM encore en attente. Livraison interrompue.'
  done
}

require_brvm_only_plan() {
  local plan=$1 files=()
  mapfile -t files < <(grep -Eo '[0-9]+_[^[:space:]]+\.sql' <<< "$plan")
  grep -Fxq 'Would push these migrations:' <<< "$plan" &&
    [[ ${#files[@]} == 1 && ${files[0]} == "$BRVM_MIGRATION" ]] ||
    fail 'Le plan doit contenir uniquement la migration BRVM attendue.'
}

verify_brvm_target() {
  [[ ${SUPABASE_PROJECT_REF:-} == 'ntonjvdvgrmqbzlcrlqy' &&
     ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${GITHUB_REPOSITORY:-} == 'Traoreby/sirax' &&
     ${GITHUB_REF:-} == refs/heads/main && -n ${GITHUB_SHA:-} ]] ||
    fail 'La livraison BRVM exige un lancement manuel sur main dans Traoreby/sirax.'
  bash scripts/ci/verify-supabase-target.sh
  [[ $(gh api 'repos/Traoreby/sirax/git/ref/heads/main' --jq '.object.sha') == "$GITHUB_SHA" ]] ||
    fail 'Le commit ne correspond plus au HEAD de main.'
}

brvm_read_only() {
  jq -n --rawfile query "$1" '{query: $query, read_only: true}' |
    curl --silent --show-error --fail --proto '=https' --max-time 60 \
      --header "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
      --header 'Content-Type: application/json' --data-binary @- \
      "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/database/query"
}

require_brvm_layout() {
  local phase=$1 result
  result=$(brvm_read_only supabase/brvm-phase-3a/verify-installed-readonly.sql)
  jq -e --arg phase "$phase" '
    length == 1 and (.[0] |
      .schema_owner == "postgres" and .schema_exposed == false and
      (.brvm_roles | map(.role) | sort) == ["sirax_brvm_admin_api","sirax_brvm_admin_edge"] and
      all(.brvm_roles[]; (any(.bypass_rls,.inherit,.auth_usage,.schema_create,.private_usage; . != false) | not) and
        (if .role == "sirax_brvm_admin_edge" and $phase == "installed" then (.login | type) == "boolean"
          else .login == ($phase == "edge" and .role == "sirax_brvm_admin_edge") end)) and
      (.brvm_tables | map(.table) | sort) == ["audit_events","memberships"] and
      all(.brvm_tables[]; .owner == "postgres" and .rls and .force_rls and
        (.edge_has_any_access == false)) and
      (.brvm_policies | map([.table,.policy,.command]) | sort) ==
        [["audit_events","brvm_audit_append","INSERT"],["audit_events","brvm_audit_read","SELECT"],["memberships","brvm_memberships_api","ALL"]] and
      all(.brvm_policies[]; .roles == ["sirax_brvm_admin_api"]) and
      (.brvm_functions | map(.function) | sort) ==
        ["confirmed_user","operate_membership","record_membership","sirax_brvm_admin_command","valid_session"] and
      all(.brvm_functions[];
        (.settings | index("search_path=pg_catalog")) != null and
        (any(.public_execute,.anon_execute,.authenticated_execute,.service_execute; . != false) | not) and
        (.edge_execute == (.function == "sirax_brvm_admin_command")) and
        (.security_definer == (.function != "record_membership")) and
        (.owner == (if .function == "operate_membership" or .function == "sirax_brvm_admin_command"
          then "sirax_brvm_admin_api" else "postgres" end)))
    )
  ' <<< "$result" > /dev/null || fail 'Les propriétaires, droits SQL ou politiques RLS BRVM sont différents des valeurs attendues.'
}

require_clear_brvm_preflight() {
  local result=$1 details
  details=$(jq -ce 'select(type == "array" and length == 1 and (.[0] | type == "object")) | .[0] |
    {query_role,migration_role,migration_role_can_login,server_version_num,postgres_16_or_newer,can_create_role,can_create_schema,
     can_access_auth,no_candidate_objects,candidate_objects,missing_auth_columns_or_privileges}' <<< "$result") ||
    fail 'Réponse du préflight BRVM illisible. Vérifier le format renvoyé par l’API de gestion.'
  printf 'Contrôles BRVM (métadonnées SQL) : %s\n' "$details"
  jq -e '.migration_role == "postgres" and .migration_role_can_login == true and .postgres_16_or_newer == true and
    .can_create_role == true and .can_create_schema == true and .can_access_auth == true and
    .no_candidate_objects == true and .candidate_objects == [] and .missing_auth_columns_or_privileges == []' \
    <<< "$details" > /dev/null ||
    fail 'Le contrôle préalable BRVM a échoué. Voir les métadonnées SQL ci-dessus.'
}

run_brvm_preflight() {
  local result
  result=$(brvm_read_only supabase/brvm-phase-3a/preflight-readonly.sql) ||
    fail 'Impossible d’exécuter le contrôle BRVM en lecture seule via l’API de gestion.'
  require_clear_brvm_preflight "$result"
}

inspect_brvm_schema() {
  local history
  history=$(brvm_read_only supabase/brvm-phase-3a/migration-history-readonly.sql)
  jq -e 'type == "array" and all(.[]; (.version | type) == "string")' <<< "$history" > /dev/null ||
    fail 'L’historique des migrations renvoyé par l’API de gestion est illisible.'
  if jq -e --arg version "$BRVM_VERSION" 'any(.[]; .version == $version)' <<< "$history" > /dev/null; then
    printf 'Version %s enregistrée. Vérification du schéma existant en lecture seule.\n' "$BRVM_VERSION"
    require_brvm_layout installed
  else
    printf 'Version %s absente. Vérification des prérequis et des collisions en lecture seule.\n' "$BRVM_VERSION"
    run_brvm_preflight
  fi
}

apply_brvm_schema() {
  local history plan empty
  supabase link --project-ref "$SUPABASE_PROJECT_REF"
  [[ -f supabase/.temp/project-ref && $(<supabase/.temp/project-ref) == "$SUPABASE_PROJECT_REF" ]] ||
    fail 'La liaison CLI Production ne correspond pas à la cible BRVM.'
  history=$(supabase migration list --linked)
  require_remote_version "$history" "${INITIAL_MIGRATION%%_*}"
  if migration_in_remote_history "$history" "$BRVM_VERSION"; then
    require_brvm_layout installed
    printf '%s\n' 'La migration BRVM est déjà dans l’historique et son schéma est conforme.'
    printf '\n- BRVM : migration déjà enregistrée, schéma vérifié.\n' >> "$GITHUB_STEP_SUMMARY"
    return
  else
    [[ $? == 1 ]] || fail 'La sortie de migration list est illisible.'
  fi
  run_brvm_preflight
  plan=$(supabase db push --linked --dry-run 2>&1)
  require_brvm_only_plan "$plan"
  verify_brvm_target
  supabase db push --linked --yes
  history=$(supabase migration list --linked)
  require_remote_version "$history" "$BRVM_VERSION"
  require_brvm_layout schema
  empty=$(brvm_read_only supabase/brvm-phase-3a/verify-empty-readonly.sql)
  jq -e 'length == 1 and .[0].empty_memberships == true and .[0].empty_audit == true' <<< "$empty" > /dev/null ||
    fail 'Les tables BRVM nouvellement installées ne sont pas vides.'
  printf '\n- BRVM : migration `%s` appliquée et contrôlée.\n' "$BRVM_VERSION" >> "$GITHUB_STEP_SUMMARY"
}

require_brvm_secrets() {
  jq -e 'type == "array" and
    any(.[]; .name == "SIRAX_BRVM_DATABASE_URL") and
    any(.[]; .name == "SIRAX_BRVM_PRODUCTION_REF")' > /dev/null ||
    fail 'Les secrets d’exécution BRVM sont manquants dans Supabase.'
}

historical_functions() {
  jq -c --arg slug "$BRVM_FUNCTION" '
    if type != "array" then error("Inventaire invalide") else
      map(select(.slug != $slug) | {slug,version,status,verify_jwt}) | sort_by(.slug)
    end'
}

deploy_brvm_edge() {
  local history before after previous_version code
  history=$(brvm_read_only supabase/brvm-phase-3a/migration-history-readonly.sql)
  jq -e --arg version "$BRVM_VERSION" 'type == "array" and any(.[]; .version == $version)' <<< "$history" > /dev/null ||
    fail 'La migration BRVM doit être enregistrée avant le déploiement de brvm-admin.'
  require_brvm_layout edge
  supabase secrets list --project-ref "$SUPABASE_PROJECT_REF" --output json | require_brvm_secrets
  before=$(supabase functions list --project-ref "$SUPABASE_PROJECT_REF" --output json)
  previous_version=$(jq -r --arg slug "$BRVM_FUNCTION" '[.[] | select(.slug == $slug) | .version] | first // 0' <<< "$before")
  verify_brvm_target
  supabase functions deploy "$BRVM_FUNCTION" --project-ref "$SUPABASE_PROJECT_REF" --use-api
  after=$(supabase functions list --project-ref "$SUPABASE_PROJECT_REF" --output json)
  jq -e --arg slug "$BRVM_FUNCTION" --argjson prev "$previous_version" '
    any(.[]; .slug == $slug and .status == "ACTIVE" and .verify_jwt == true and .version > $prev)
  ' <<< "$after" > /dev/null || fail 'La nouvelle version Edge active avec vérification JWT n’a pas été confirmée.'
  [[ $(historical_functions <<< "$before") == "$(historical_functions <<< "$after")" ]] ||
    fail 'L’inventaire des autres fonctions a changé pendant le déploiement BRVM.'

  local endpoint="https://$SUPABASE_PROJECT_REF.supabase.co/functions/v1/$BRVM_FUNCTION"
  code=$(curl --silent --show-error --proto '=https' --max-time 20 --output /dev/null \
    --write-out '%{http_code}' --request POST --header 'Content-Type: application/json' --data '{"action":"access"}' "$endpoint")
  [[ $code == 401 || $code == 403 ]] || fail 'La fonction ne refuse pas correctement un appel sans jeton.'
  code=$(curl --silent --show-error --proto '=https' --max-time 20 --output /dev/null \
    --write-out '%{http_code}' --request POST --header 'Content-Type: application/json' \
    --header 'Authorization: Bearer invalid-probe' --data '{"action":"access"}' "$endpoint")
  [[ $code == 401 || $code == 403 ]] || fail 'La fonction ne refuse pas correctement un jeton invalide.'
  # No OPTIONS request is needed to prove the allowlist: the gateway can answer it.
  # The production origin rule is covered by the local handler test and reviewed in the package.
  printf '\n- BRVM : nouvelle version Edge active, JWT activé, appels non authentifiés refusés. Parcours MFA non testé.\n' >> "$GITHUB_STEP_SUMMARY"
}

run_brvm_release() {
  validate_dispatch_inputs
  local mode=${1:-}
  [[ $# == 1 && $mode == "$BRVM_REQUESTED_MODE" ]] ||
    fail 'Le mode BRVM exécuté diffère du mode demandé.'
  [[ $BOOTSTRAP_REQUESTED == false && $mode != aucune ]] ||
    fail 'La livraison BRVM exige initialiser_production=false et un mode actif.'
  printf 'BRVM : mode demandé=%s, mode exécuté=%s, initialiser_production=%s\n' \
    "$BRVM_REQUESTED_MODE" "$mode" "$BOOTSTRAP_REQUESTED"
  [[ -n ${SUPABASE_ACCESS_TOKEN:-} ]] || fail 'Le secret GitHub SUPABASE_ACCESS_TOKEN est requis.'
  verify_brvm_target
  case $mode in
    preflight) inspect_brvm_schema ;;
    schema)
      [[ -n ${SUPABASE_DB_PASSWORD:-} ]] || fail 'Le secret GitHub SUPABASE_DB_PASSWORD est requis.'
      apply_brvm_schema
      ;;
    edge) deploy_brvm_edge ;;
    *) fail 'Action BRVM inconnue.' ;;
  esac
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  run_brvm_release "$@"
fi
