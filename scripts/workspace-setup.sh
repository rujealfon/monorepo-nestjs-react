#!/usr/bin/env bash
# orca.yaml scripts.setup: prepares a new Orca workspace checkout, on this computer or on
# a Fly.io Sprite made by the `sprites` recipe (scripts/orca-vm/sprites.sh).
#  - On a Sprite: scripts/orca-vm/sprite-services.sh, which is idempotent. It makes sure
#    Node 22, the pinned pnpm and the Sprite's Postgres 18 cluster are in place, installs
#    this checkout's dependencies, and creates apps/api/.env from its example.
#  - Elsewhere: copies apps/api/.env from the primary checkout when it has one, otherwise
#    from apps/api/.env.example (an existing file is kept), then installs dependencies
#    from the lockfile. Postgres stays with `pnpm db:up` (Docker), as in the README.
# It never resets the branch, touches the database, or writes a secret.
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

if command -v sprite-env >/dev/null 2>&1; then
  exec "${repo_root}/scripts/orca-vm/sprite-services.sh"
fi

common_dir="$(git rev-parse --path-format=absolute --git-common-dir)"
primary_root="$(dirname "$common_dir")"
env_file=apps/api/.env
if [ ! -f "$env_file" ]; then
  if [ "$primary_root" != "$repo_root" ] && [ -f "${primary_root}/${env_file}" ]; then
    cp "${primary_root}/${env_file}" "$env_file"
    echo "copied ${env_file} from the primary checkout"
  elif [ -f "${env_file}.example" ]; then
    cp "${env_file}.example" "$env_file"
    echo "created ${env_file} from ${env_file}.example"
  fi
fi

pnpm install --frozen-lockfile --prefer-offline
