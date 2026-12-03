#!/usr/bin/env bash
set -euo pipefail

version=2.75.0
archive="$RUNNER_TEMP/supabase_linux_amd64.tar.gz"
bin="$RUNNER_TEMP/sirax-cli"
mkdir -p "$bin"
curl --fail --silent --show-error --location --retry 3 --proto '=https' \
  "https://github.com/supabase/cli/releases/download/v${version}/supabase_linux_amd64.tar.gz" \
  --output "$archive"
printf '%s  %s\n' 'e5597462f865d5ac72af0453358e37ecb0d85962ad6914a114a53de847303bde' "$archive" | sha256sum --check
tar -xzf "$archive" -C "$bin" supabase
[[ $("$bin/supabase" --version) == "$version" ]]
echo "$bin" >> "$GITHUB_PATH"
