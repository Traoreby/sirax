#!/usr/bin/env bash
set -euo pipefail

if [[ "$SUPABASE_PROJECT_REF" != "$VERIFIED_PROJECT_REF" ]]; then
  echo '::error::SUPABASE_PROJECT_REF diffère du projet Production SIRAX vérifié.'
  exit 1
fi
if ! grep -Fxq "project_id = \"$SUPABASE_PROJECT_REF\"" supabase/config.toml; then
  echo '::error::La référence Production ne correspond pas à supabase/config.toml.'
  exit 1
fi
