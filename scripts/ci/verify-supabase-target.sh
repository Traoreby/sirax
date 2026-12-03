#!/usr/bin/env bash
set -euo pipefail

if ! grep -Fxq "project_id = \"$SUPABASE_PROJECT_REF\"" supabase/config.toml; then
  echo '::error::La référence Production ne correspond pas à supabase/config.toml.'
  exit 1
fi
