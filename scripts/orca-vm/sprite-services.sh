#!/usr/bin/env bash
# Provisions a Fly.io Sprite for this repository. The orca.yaml `sprites` recipe runs it
# after the checkout (sprites.sh registers the resulting services from the host side).
# Idempotent: a second run checks each piece and changes nothing.
#  - Bun at the version pinned in packageManager, which installs, runs and tests the
#    workspace, and Node 24 (pinned here) for the tools whose bin scripts start with a node
#    shebang and for the recipe's own JSON helpers. Both go in ~/.local/bin, which comes
#    first on the Sprite's PATH.
#  - The workspace's dependencies, with `bun install --frozen-lockfile`.
#  - Postgres 18, the same major as compose.yaml's postgres:18-alpine, as one cluster
#    owned by the Sprite user at ~/.local/share/monorepo-nestjs-react/postgres/18. The
#    image has no Docker, so this replaces the compose container. Role, password and
#    development database are app/app/app, as in compose, on 127.0.0.1:5432, which is what
#    apps/api/test/database-url.ts defaults to: the e2e preload drops and recreates app_test
#    on the same cluster. Data is lost when the Sprite is destroyed, by design.
#  - apps/api/.env copied from .env.example when missing (an existing one is kept).
# With --toolchain it installs only Node and Bun.
set -euo pipefail

toolchain_only=0
case "${1:-}" in
  --toolchain) toolchain_only=1 ;;
  '') ;;
  *) echo "usage: $0 [--toolchain]" >&2; exit 2 ;;
esac

node_version=24.24.0
pg_major=18
data_root="${HOME}/.local/share/monorepo-nestjs-react"
bin_dir="${HOME}/.local/bin"
pg_bin="/usr/lib/postgresql/${pg_major}/bin"
pg_dir="${data_root}/postgres/${pg_major}"
pg_socket="${data_root}/postgres-socket"
postgres_script="${HOME}/.orca-postgres.sh"
repo_root="$(git rev-parse --show-toplevel)"

log() { printf '[sprite-services] %s\n' "$*"; }

# Node and Bun unpack into ~/.local/share, which a bare image may not have yet.
mkdir -p "$bin_dir" "${HOME}/.local/share"

# Node 24 and Bun.
node_dir="${HOME}/.local/share/node-v${node_version}"
if [ ! -x "${node_dir}/bin/node" ]; then
  log "installing Node ${node_version}"
  arch="$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
  tarball="node-v${node_version}-linux-${arch}.tar.xz"
  dl="$(mktemp -d)"
  curl -fsSL -o "${dl}/${tarball}" "https://nodejs.org/dist/v${node_version}/${tarball}"
  curl -fsSL -o "${dl}/SHASUMS256.txt" "https://nodejs.org/dist/v${node_version}/SHASUMS256.txt"
  (cd "$dl" && grep -E "  ${tarball}\$" SHASUMS256.txt | sha256sum --check --quiet)
  mkdir "${dl}/node"
  tar -xJf "${dl}/${tarball}" -C "${dl}/node" --strip-components=1
  rm -rf "$node_dir"
  mv "${dl}/node" "$node_dir"
  rm -rf "$dl"
fi
for tool in node npm npx corepack; do
  ln -sfn "${node_dir}/bin/${tool}" "${bin_dir}/${tool}"
done
export PATH="${bin_dir}:${PATH}"
hash -r

package_manager="$(node -p 'require(process.argv[1]).packageManager' "${repo_root}/package.json")"
case "$package_manager" in
  bun@*) bun_version="${package_manager#bun@}" ;;
  *) log "error: packageManager is ${package_manager}, not bun@<version>"; exit 1 ;;
esac
# The release zip, checked against the release's SHASUMS256.txt like Node's tarball. Each
# version gets its own directory, so a bump installs beside the old one.
bun_dir="${HOME}/.local/share/bun-v${bun_version}"
if [ ! -x "${bun_dir}/bun" ]; then
  log "installing Bun ${bun_version}"
  arch="$(uname -m | sed 's/x86_64/x64/; s/arm64/aarch64/')"
  asset="bun-linux-${arch}"
  release="https://github.com/oven-sh/bun/releases/download/bun-v${bun_version}"
  dl="$(mktemp -d)"
  curl -fsSL -o "${dl}/${asset}.zip" "${release}/${asset}.zip"
  curl -fsSL -o "${dl}/SHASUMS256.txt" "${release}/SHASUMS256.txt"
  (cd "$dl" && grep -E "  ${asset}\.zip\$" SHASUMS256.txt | sha256sum --check --quiet)
  # unzip is not in every image; Python's zipfile does the same, without the mode bits.
  if command -v unzip >/dev/null 2>&1; then
    unzip -q "${dl}/${asset}.zip" -d "$dl"
  else
    python3 -m zipfile -e "${dl}/${asset}.zip" "$dl"
  fi
  chmod 755 "${dl}/${asset}/bun"
  rm -rf "$bun_dir"
  mv "${dl}/${asset}" "$bun_dir"
  rm -rf "$dl"
fi
# bunx is bun under another name, as Bun's own installer sets it up.
ln -sfn "${bun_dir}/bun" "${bin_dir}/bun"
ln -sfn "${bun_dir}/bun" "${bin_dir}/bunx"
hash -r
if [ "$toolchain_only" = 1 ]; then
  log "ready: Node $(node --version), Bun $(bun --version)"
  exit 0
fi

# Dependencies, installed the way CI installs them: a Sprite workspace is only useful with
# node_modules, and a lockfile out of step with package.json should fail here, not later.
log "installing dependencies with Bun"
(cd "$repo_root" && bun install --frozen-lockfile) \
  || { log "error: bun install --frozen-lockfile failed"; exit 1; }

# Postgres. The Sprite has no init system: block package start scripts, and stop
# postgresql-common from creating its own cluster, because the cluster below is ours and
# binds 5432. Both are removed again even when the install fails.
if [ ! -x "${pg_bin}/postgres" ]; then
  log "installing postgresql-${pg_major}"
  printf '#!/bin/sh\nexit 101\n' | sudo -n tee /usr/sbin/policy-rc.d >/dev/null
  trap 'sudo -n rm -f /usr/sbin/policy-rc.d' EXIT
  sudo -n chmod 0755 /usr/sbin/policy-rc.d
  sudo -n mkdir -p /etc/postgresql-common/createcluster.d
  echo 'create_main_cluster = false' \
    | sudo -n tee "/etc/postgresql-common/createcluster.d/sprites.conf" >/dev/null
  sudo -n DEBIAN_FRONTEND=noninteractive apt-get update -qq
  sudo -n DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    "postgresql-${pg_major}" >/dev/null \
    || { log "error: the Sprite's apt repositories do not provide postgresql-${pg_major}"; exit 1; }
  sudo -n rm -f /usr/sbin/policy-rc.d
  trap - EXIT
  [ -x "${pg_bin}/postgres" ] || { log "error: postgresql-${pg_major} installed without ${pg_bin}/postgres"; exit 1; }
fi

mkdir -p "$pg_socket"
if [ ! -s "${pg_dir}/PG_VERSION" ]; then
  log "initializing Postgres ${pg_major} in ${pg_dir}"
  # Built beside the target and moved into place, so an interrupted first run cannot leave
  # a data directory that later runs accept as finished but that never got its settings.
  init_dir="${pg_dir}.init-$$"
  trap 'rm -rf "$init_dir"' EXIT
  rm -rf "$init_dir"
  mkdir -p "$init_dir"
  # The password file keeps app's password off the command line; app is the superuser,
  # as POSTGRES_USER is in compose.yaml. Collation is C (what the postgres:18-alpine image
  # initdb's with), while ctype follows the locale, so lower() and ILIKE see UTF-8.
  pwfile="$(umask 077; mktemp)"
  printf 'app\n' >"$pwfile"
  "${pg_bin}/initdb" -D "$init_dir" -U app --pwfile="$pwfile" \
    --auth-local=trust --auth-host=scram-sha-256 -E UTF8 \
    --locale=C --lc-ctype=C.UTF-8 >/dev/null
  rm -f "$pwfile"
  {
    printf '# Written by scripts/orca-vm/sprite-services.sh.\n'
    printf "listen_addresses = '127.0.0.1'\n"
    printf 'port = 5432\n'
    printf "unix_socket_directories = '%s'\n" "$pg_socket"
    printf "timezone = 'UTC'\nlog_timezone = 'UTC'\n"
  } >>"${init_dir}/postgresql.conf"
  rm -rf "$pg_dir"
  mv "$init_dir" "$pg_dir"
  trap - EXIT
fi

# The service the host-side recipe registers: it runs the postmaster in the foreground, so
# the Sprite's service log carries its output and a crash restarts it. It lives outside the
# checkout, so switching a workspace to an older branch cannot break the service.
{
  printf '#!/bin/bash\n'
  printf '# Written by scripts/orca-vm/sprite-services.sh: the Sprite service postgres.\n'
  printf 'exec %q -D %q\n' "${pg_bin}/postgres" "$pg_dir"
} >"$postgres_script"
chmod 700 "$postgres_script"

# The app database, and only that: apps/api/test/e2e-preload.ts drops and creates
# app_test itself, through the same superuser. The cluster in this script runs only long
# enough to create it: the `postgres` service the host-side recipe registers keeps it up.
pg_ctl="${pg_bin}/pg_ctl"
started=0
stop_boot() { [ "$started" != 1 ] || "${pg_ctl}" -D "$pg_dir" -m fast -w stop >/dev/null 2>&1 || true; }
trap stop_boot EXIT
if ! "${pg_bin}/pg_isready" -h 127.0.0.1 -p 5432 -q; then
  if "${pg_ctl}" -D "$pg_dir" status >/dev/null 2>&1; then
    # A service from an earlier run owns the data directory and is still recovering: wait
    # for it instead of starting a second postmaster, which would fail on the lock file.
    for _ in $(seq 1 60); do
      "${pg_bin}/pg_isready" -h 127.0.0.1 -p 5432 -q && break
      sleep 1
    done
    "${pg_bin}/pg_isready" -h 127.0.0.1 -p 5432 -q \
      || { log "error: the Postgres in ${pg_dir} is running but does not answer on 127.0.0.1:5432"; exit 1; }
  else
    "${pg_ctl}" -D "$pg_dir" -l "${data_root}/postgres-boot.log" -w start >/dev/null
    started=1
  fi
fi
psql=("${pg_bin}/psql" -h "$pg_socket" -p 5432 -U app -d postgres -qAt)
if [ "$("${psql[@]}" -c "select 1 from pg_database where datname = 'app'")" != 1 ]; then
  "${psql[@]}" -c 'CREATE DATABASE app'
  log "created the app database"
fi
stop_boot
started=0
trap - EXIT

# The API and `bun run --filter api migration:run` both read apps/api/.env (Bun loads it); it already points
# at this cluster. An existing file is kept.
if [ -f "${repo_root}/apps/api/.env.example" ] && [ ! -f "${repo_root}/apps/api/.env" ]; then
  cp "${repo_root}/apps/api/.env.example" "${repo_root}/apps/api/.env"
  log "created apps/api/.env from .env.example"
fi

log "ready: Node $(node --version), Bun $(bun --version), Postgres ${pg_major} for the postgres service on 127.0.0.1:5432"
