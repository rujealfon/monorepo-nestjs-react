#!/usr/bin/env bash
# sprites.sh <create|suspend|resume|destroy>: the orca.yaml `sprites` recipe.
#
# Runs a workspace on a Fly.io Sprite from the Sprites 2 public beta. Every management
# call is `fly sprites` (flyctl), because the standalone `sprite` CLI speaks only the
# Sprites 1 API; the only in-Sprite use of `sprite-env` is the keep-awake hold.
#
#  1. create the Sprite, named after ORCA_VM_INSTANCE_ID; one with that exact name is
#     reused, so a retried create is idempotent;
#  2. install Orca on it (the server-only tarball, else the orca-ide .deb) and send the
#     repository as a git bundle, checked out at the workspace's branch or commit;
#  3. register the Sprite's `http` service on the workspace port running the supervised
#     /home/sprite/.orca-serve.sh, make its URL public, wait for the listener, and mint the
#     pairing code with `orca pair` on that live service. The code must come from the
#     running service: the `--recipe-json` one-shot mints an offer bound to its own
#     runtime, and the supervised server that replaces it refuses that offer;
#  4. install Node 22, the pinned pnpm and the workspace's dependencies, provision Postgres
#     18 as one cluster owned by the Sprite user (role, password and development database
#     app/app/app on 127.0.0.1:5432, matching compose.yaml, since the image has no Docker),
#     copy apps/api/.env from its example, park the `origin` remote
#     (sprite-git-login.sh --park), then agent tooling (agent-tooling.sh, warn only);
#  5. register a `postgres` service that runs that cluster in the foreground, so it
#     returns after a wake, and wait for it to answer;
#  6. unless SPRITES_KEEP_AWAKE=0, register an `http-awake` service that renews
#     `sprite-env keep-awake --for 90s` while Orca reports a working agent.
#
# The Sprite's Postgres lives on its own disk, so a destroyed Sprite takes its data with
# it (migrations rebuild the schema), and two worktrees on one Sprite cannot run the e2e
# suite at the same time: it drops and recreates app_test.
#
# suspend saves the Sprite's memory with `fly sprites stop --suspend`, so the pairing
# code and the orca serve listener survive (SPRITES_SUSPEND_MODE=cold discards memory
# instead); resume starts it and mints a fresh code the same way; destroy deletes the
# Sprite.
#
# Configuration (environment, then the optional repo-local state file, then a default):
#  SPRITES_ORG / scripts/orca-vm/sprites-state.json's org / ruje-alfon-856-sprites-2
#  SPRITES_NAME_PREFIX (default orca), SPRITES_PORT / ORCA_PORT (default 8080),
#  SPRITES_PROJECT_ROOT (default /home/sprite/<repo folder>),
#  SPRITES_ORCA_VERSION / ORCA_VERSION (default 1.4.256), SPRITES_KEEP_AWAKE,
#  SPRITES_RAM_GB (default 16), SPRITES_CPUS / SPRITES_DISK_GB (unset: the beta
#    default 8 vCPU, 100 GB disk), SPRITES_SWAP_GB (unset: the image's own
#    512 MB swap partition).
#
# Stdout carries only the recipe JSON; progress goes to stderr.
#
# create needs flyctl 0.5.34 or newer, the version the Sprites 2 docs require: builds
# before 0.5.33 cannot parse the Sprites 2 API's service responses.
set -euo pipefail

phase="${1:?usage: sprites.sh <create|suspend|resume|destroy>}"
log() { printf '[sprites] %s\n' "$*" >&2; }
die() { log "error: $*"; exit 1; }

recipe_id="sprites"
default_org="ruje-alfon-856-sprites-2"
default_orca_version="1.4.256"
# The Sprites 2 API changed its service responses with flyctl 0.5.33: older builds fail to
# register a service with "the Sprites API ended the stream without a result", and cannot
# even parse `sprites services list`. The Sprites 2 docs require 0.5.34 or newer.
minimum_fly_version="0.5.34"
remote_home="/home/sprite"
serve_script="${remote_home}/.orca-serve.sh"
awake_script="${remote_home}/.orca-keep-awake.sh"
postgres_script="${remote_home}/.orca-postgres.sh"
service_name="http"
awake_service_name="http-awake"
postgres_service_name="postgres"
# Where sprite-services.sh puts the cluster; used only for its readiness check and logs.
postgres_bin="/usr/lib/postgresql/18/bin"
port="${SPRITES_PORT:-${ORCA_PORT:-8080}}"
case "$port" in '' | *[!0-9]*) die "the Sprite port must be a number, not ${port}" ;; esac

# Sprite size, in the units `fly sprites create` takes. RAM defaults to 16 GB (the Sprites 2
# beta default is 8 GB); unset CPUs and disk keep the beta default: 8 vCPU, 100 GB disk.
# The disk can grow but never shrink.
cpus="${SPRITES_CPUS:-}"
ram_gb="${SPRITES_RAM_GB:-16}"
disk_gb="${SPRITES_DISK_GB:-}"
case "$cpus" in '' | *[!0-9]* | 0) [ -z "$cpus" ] || die "SPRITES_CPUS must be a whole number of vCPUs, not ${cpus}" ;; esac
case "$ram_gb" in '' | *[!0-9.]* | *.*.* | 0 | 0.0) [ -z "$ram_gb" ] || die "SPRITES_RAM_GB must be a number of GiB, not ${ram_gb}" ;; esac
case "$disk_gb" in '' | *[!0-9.]* | *.*.* | 0 | 0.0) [ -z "$disk_gb" ] || die "SPRITES_DISK_GB must be a number of GiB, not ${disk_gb}" ;; esac
# Optional extra swap on top of the base image's 512 MB partition. Unset keeps the image as is.
swap_gb="${SPRITES_SWAP_GB:-}"
case "$swap_gb" in '' | *[!0-9]* | 0) [ -z "$swap_gb" ] || die "SPRITES_SWAP_GB must be a whole number of GiB, not ${swap_gb}" ;; esac

repo_root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
state_file="${SPRITES_STATE_FILE:-${repo_root}/scripts/orca-vm/${recipe_id}-state.json}"
registry_dir="${SPRITES_REGISTRY_DIR:-${XDG_CONFIG_HOME:-${HOME}/.config}/orca-${recipe_id}/sprites}"
name_prefix="${SPRITES_NAME_PREFIX:-orca}"

org="" name="" repo_dir="" repo_url="" repo_ref="" origin_head="" project_root=""
orca_version="" orca_version_from="" keep_awake=1 server_base="${SPRITES_SERVER_BASE:-}"
payload="{}"
step_started=0
ok=0
# Set only when this run's `sprites create` succeeded, so a failed retry never destroys a
# Sprite (and its database and uncommitted work) that it merely reused.
sprite_created=0
# An Orca started from the Dock has a GUI PATH, which usually omits Homebrew's bin and
# flyctl's installer directory; fall back to the installer's default location.
fly_bin="$(command -v flyctl 2>/dev/null || command -v fly 2>/dev/null || true)"
if [ -z "$fly_bin" ] && [ -x "${HOME}/.fly/bin/flyctl" ]; then fly_bin="${HOME}/.fly/bin/flyctl"; fi

need_fly() {
  [ -n "$fly_bin" ] \
    || die "flyctl is not on PATH or at ~/.fly/bin/flyctl (install it from https://fly.io/docs/flyctl/install, then run fly auth login)"
}
need_node() { command -v node >/dev/null 2>&1 || die "node is not on PATH; the recipe uses it to read and write JSON"; }

# check_fly_version: create only. Failing here beats a cryptic stream error three steps in.
check_fly_version() {
  local v major minor patch
  v="$("$fly_bin" version 2>/dev/null | head -n 1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1 || true)"
  [ -n "$v" ] || { log "warning: could not read the flyctl version; this recipe needs ${minimum_fly_version} or newer"; return 0; }
  IFS=. read -r major minor patch <<<"$v"
  if [ "$major" -gt 0 ] || [ "$minor" -gt 5 ] \
    || { [ "$minor" -eq 5 ] && [ "$patch" -ge 34 ]; }; then
    return 0
  fi
  die "flyctl ${v} is older than ${minimum_fly_version}, the version the Sprites 2 docs require (builds before 0.5.33 fail to register a service with \"the Sprites API ended the stream without a result\"). Upgrade to ${minimum_fly_version} or newer (brew upgrade flyctl, or fly version update) and run create again"
}

# fly sprites exec --env splits on commas, so a value carrying one would arrive corrupted.
comma_free() { case "$2" in *,*) return 1 ;; esac; }
check_env_value() {
  comma_free "$1" "$2" || die "$1 must not contain a comma (fly sprites exec -e splits on commas): $2"
}

step_start() { step_started="$(date +%s)"; log "[$1/5] $2"; }
step_done() { log "      done ($(( $(date +%s) - step_started ))s)"; }

state_value() { # state_value <key>: a value from the optional repo-local state file
  [ -r "$state_file" ] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node -e '
    const fs = require("node:fs");
    try {
      const s = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const v = s[process.argv[2]];
      if (v !== undefined && v !== null && String(v) !== "") process.stdout.write(String(v));
    } catch {}
  ' "$state_file" "$1" 2>/dev/null || true
}

resolve_org() {
  org="${SPRITES_ORG:-}"
  [ -n "$org" ] || org="$(state_value org)"
  org="${org:-$default_org}"
}

resolve_keep_awake() {
  case "${SPRITES_KEEP_AWAKE:-1}" in
    1 | true | yes | '') keep_awake=1 ;;
    0 | false | no) keep_awake=0 ;;
    *) die "SPRITES_KEEP_AWAKE must be 1 or 0, not ${SPRITES_KEEP_AWAKE}" ;;
  esac
}

payload_top() { # payload_top <key>: a top-level string field; the payload is on stdin
  node -e '
    const d = JSON.parse(require("node:fs").readFileSync(0, "utf8") || "{}");
    const v = d[process.argv[1]];
    process.stdout.write(typeof v === "string" ? v : "");
  ' "$1"
}

payload_result() { # payload_result <key>: a string field of recipeResult; payload is on stdin
  node -e '
    const d = JSON.parse(require("node:fs").readFileSync(0, "utf8") || "{}");
    const v = d.recipeResult?.[process.argv[1]];
    process.stdout.write(typeof v === "string" ? v : "");
  ' "$1"
}

payload_value() { # payload_value <key>: a userData string field; the payload is on stdin
  node -e '
    const d = JSON.parse(require("node:fs").readFileSync(0, "utf8") || "{}");
    const u = d.recipeResult?.userData ?? d.userData ?? {};
    const v = u[process.argv[1]];
    process.stdout.write(v === undefined || v === null ? "" : String(v));
  ' "$1"
}

payload_field() { # payload_field <payload_top|payload_result|payload_value> <key>: $payload through a helper
  printf '%s' "$payload" | "$1" "$2"
}

# The one pairing check shared by create and resume: `orca pair --json` output on stdin.
# Prints the non-empty result.pairingUrl on success; prints the parsed error message (or a
# readable fallback) and exits non-zero on failure. <exec-status> names the failed exec.
pairing_url_from_result() {
  node -e '
    const rc = process.argv[1] || "0";
    let r;
    try { r = JSON.parse(require("node:fs").readFileSync(0, "utf8")); } catch { r = null; }
    if (!r || r.ok !== true) {
      const msg = r?.error?.message;
      const fallback = rc === "0"
        ? "orca pair printed no readable result"
        : `orca pair printed no readable result (fly sprites exec exited ${rc})`;
      process.stdout.write(typeof msg === "string" && msg !== "" ? msg : fallback);
      process.exit(1);
    }
    const code = r.result?.pairingUrl;
    if (typeof code !== "string" || code === "") {
      process.stdout.write("orca pair returned no result.pairingUrl");
      process.exit(1);
    }
    process.stdout.write(code);
  ' "${1:-0}"
}

read_payload() {
  if [ -t 0 ]; then payload="{}"; else payload="$(cat)"; fi
  [ -n "$payload" ] || payload="{}"
}

sanitize_name() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9-' '-' | sed -E 's/-+/-/g; s/^-//; s/-$//'
}

sprite_name_for() { # sprite_name_for <instance-id>: the Sprites 2 sprite name
  local hash max candidate
  hash="$(node -e 'process.stdout.write(require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex").slice(0, 12))' "$1")"
  max=$((55 - ${#hash} - 1))
  candidate="$(sanitize_name "$(printf '%s' "${name_prefix}-${recipe_id}" | cut -c1-"$max")-$hash")"
  [ "${#candidate}" -le 55 ] || die "Sprite name too long: ${candidate}"
  printf '%s' "$candidate"
}

sprite_url() { # sprite_url <name>: its URL, empty when no sprite has that exact name
  local out
  out="$("$fly_bin" sprites list -o "$org" --prefix "$1" --json 2>&1)" \
    || die "could not list Sprites in ${org}: ${out}"
  printf '%s' "$out" | node -e '
    let d = ""; process.stdin.on("data", c => d += c).on("end", () => {
      let j; try { j = JSON.parse(d); } catch { process.exit(2); }
      const s = (j.sprites || []).find(x => x.name === process.argv[1]);
      process.stdout.write(s?.url ?? "");
    });' "$1" || die "could not read the Sprite list for ${org}"
}

destroy_sprite() { # destroy_sprite <name>: deletes it, tolerating an already-gone sprite
  local target="$1" out rc=0
  out="$("$fly_bin" sprites destroy -o "$org" "$target" -y 2>&1)" || rc=$?
  if [ "$rc" = 0 ]; then
    log "destroyed Sprite ${target}"
    forget_sprite "$target"
    return 0
  fi
  printf '%s\n' "$out" | grep -v -e '^[[:space:]]*$' >&2 || true
  case "$out" in
    *"not found"* | *"no such sprite"* | *"No such sprite"* | *"could not find"*)
      log "${target} is already gone"
      forget_sprite "$target"
      return 0
      ;;
  esac
  log "could not destroy ${target}; destroy it by hand: fly sprites destroy -o ${org} ${target} -y"
  return 1
}

# A registry of the sprites this recipe made, mirroring the plugin's, so destroy can find
# a Sprite whose create never returned a result. It holds no secrets and lives under the
# user's config directory, never in the repository.
record_sprite() { # record_sprite <name> <url> <created>
  ( umask 077; mkdir -p "$registry_dir" ) 2>/dev/null || return 0
  node -e '
    const fs = require("node:fs"), [dir, name, org, url, created] = process.argv.slice(1), e = process.env;
    const file = `${dir}/${name}.json`, now = Date.now();
    let entry = null;
    try { entry = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    entry = entry || { name, org, url: url || null, instanceId: e.ORCA_VM_INSTANCE_ID || null,
      recipeId: e.ORCA_RECIPE_ID || "sprites", projectId: e.ORCA_PROJECT_ID || null,
      repoPath: e.ORCA_REPO_PATH || null, createdAt: created ? now : null };
    entry.workspaceName = entry.workspaceName || e.ORCA_WORKSPACE_NAME || null;
    entry.url = entry.url || url || null;
    entry.recordedAt = now;
    const tmp = `${file}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(entry, null, 2) + "\n", { mode: 0o600 });
    fs.renameSync(tmp, file);
  ' "$registry_dir" "$1" "$org" "${2:-}" "${3:-}" 2>/dev/null \
    || log "could not record $1 in ${registry_dir}"
}

registry_instance() { # registry_instance <instance-id>: "<name> <org>" when recorded
  node -e '
    const fs = require("node:fs"), [dir, id] = process.argv.slice(1);
    let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch {}
    for (const f of files) {
      try {
        const e = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
        if (e.instanceId === id && /^[a-z0-9][a-z0-9-]{0,62}$/.test(e.name) && /^[A-Za-z0-9._-]+$/.test(e.org || "")) {
          process.stdout.write(`${e.name} ${e.org}`); break;
        }
      } catch {}
    }
  ' "$registry_dir" "$1" 2>/dev/null || true
}

forget_sprite() { rm -f "${registry_dir}/$1.json" 2>/dev/null || true; }

resolve_name() { # resolve_name: sets name and org from the lifecycle payload
  local o id recorded
  resolve_org
  o="$(payload_field payload_value org)"
  [ -z "$o" ] || org="$o"
  name="$(payload_field payload_value resourceId)"
  [ -n "$name" ] && return 0
  id="$(payload_field payload_top instanceId)"
  id="${id:-${ORCA_VM_INSTANCE_ID:-}}"
  [ -n "$id" ] \
    || die "the lifecycle payload has neither userData.resourceId nor an instance id, so there is no way to tell which Sprite to use"
  recorded="$(registry_instance "$id")"
  if [ -n "$recorded" ]; then
    name="${recorded%% *}"
    org="${recorded#* }"
    log "create never returned a result for this VM; using the Sprite it recorded: ${name} in ${org}"
    return 0
  fi
  name="$(sprite_name_for "$id")"
  log "create never returned a result for this VM; using the Sprite name create gives it: ${name} in ${org}"
}

# --- the repository bundle, as the Sprites plugin sends it -----------------------------

resolve_repo() {
  repo_dir="${ORCA_REPO_PATH:-${repo_root}}"
  git -C "$repo_dir" rev-parse --verify --quiet HEAD >/dev/null \
    || die "${repo_dir} is not a git repository with at least one commit"
  repo_ref="$(git -C "$repo_dir" symbolic-ref --quiet HEAD 2>/dev/null || true)"
  repo_ref="${repo_ref#refs/heads/}"
  [ -n "$repo_ref" ] || repo_ref="$(git -C "$repo_dir" rev-parse HEAD)"
  [ "$(git -C "$repo_dir" rev-parse --is-shallow-repository 2>/dev/null)" != true ] \
    || die "${repo_dir} is a shallow clone, which cannot be sent to the Sprite; run git fetch --unshallow first"
  [ -z "$(git -C "$repo_dir" config --get extensions.partialClone 2>/dev/null || true)" ] \
    || die "${repo_dir} is a partial clone (--filter), which cannot be sent to the Sprite; clone it in full"
  repo_url="$(git -C "$repo_dir" remote get-url origin 2>/dev/null || true)"
  repo_url="$(printf '%s' "$repo_url" | sed -E 's#^(https?://)[^/@]+@#\1#')"
  case "$repo_url" in
    https://* | http://*) ;;
    git@*:*) repo_url="${repo_url#git@}"; repo_url="https://${repo_url/://}" ;;
    ssh://git@*) repo_url="https://${repo_url#ssh://git@}" ;;
    *) repo_url="" ;;
  esac
  origin_head="$(git -C "$repo_dir" symbolic-ref --quiet refs/remotes/origin/HEAD 2>/dev/null || true)"
  origin_head="${origin_head#refs/remotes/}"
  local base="${repo_url%/}"
  base="${base##*/}"
  base="${base%.git}"
  [ -n "$base" ] || base="$(basename "$(git -C "$repo_dir" rev-parse --show-toplevel)")"
  base="$(printf '%s' "$base" | tr -c 'A-Za-z0-9._-' '-')"
  project_root="${SPRITES_PROJECT_ROOT:-${remote_home}/${base:-project}}"
  case "$project_root" in /*) ;; *) die "SPRITES_PROJECT_ROOT must be an absolute path on the Sprite: ${project_root}" ;; esac
  resolve_orca_version
  # Every one of these travels through fly sprites exec -e, which splits on commas.
  for v in repo_url repo_ref origin_head project_root orca_version orca_version_from server_base; do
    check_env_value "$v" "${!v}"
  done
}

resolve_orca_version() {
  local v="${SPRITES_ORCA_VERSION:-${ORCA_VERSION:-}}" pid="$$" n=0 exe app cli clis="orca-ide"
  local apps=() found
  orca_version_from="${SPRITES_ORCA_VERSION:+SPRITES_ORCA_VERSION}"
  [ -z "$v" ] || orca_version_from="${orca_version_from:-Orca}"
  if [ -z "$v" ] && [ "$(uname -s)" = Darwin ]; then
    clis="orca orca-ide /usr/local/bin/orca /opt/homebrew/bin/orca"
    while [ -n "$pid" ] && [ "$pid" -gt 1 ] 2>/dev/null && [ $((n += 1)) -le 32 ]; do
      exe="$(ps -o comm= -p "$pid" 2>/dev/null || true)"
      case "$exe" in /*.app/*) app="${exe%%.app/*}.app"; break ;; esac
      pid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    done
    [ -z "${app:-}" ] || apps+=("$app")
    apps+=(/Applications/Orca.app "$HOME/Applications/Orca.app")
    if command -v mdfind >/dev/null 2>&1; then
      found="$(mdfind 'kMDItemCFBundleIdentifier == com.stablyai.orca' 2>/dev/null | head -n 1 || true)"
      [ -z "$found" ] || apps+=("$found")
    fi
    for app in "${apps[@]}"; do
      v="$(orca_app_version "$app" || true)"
      [ -n "$v" ] && { orca_version_from="the Orca app"; break; }
    done
  elif [ -z "$v" ]; then
    v="$({ dpkg-query -W -f '${Status} ${Version}\n' orca-ide | sed -n 's/^install ok installed //p'; rpm -q --qf '%{VERSION}\n' orca-ide; } 2>/dev/null \
      | grep -oE '^[0-9]+\.[0-9]+\.[0-9]+' | head -n 1 || true)"
    [ -z "$v" ] || orca_version_from="the orca-ide package"
  fi
  if [ -z "$v" ]; then
    # shellcheck disable=SC2086 # clis is a deliberate word list
    for cli in $clis "$HOME/.local/bin/orca-ide"; do
      command -v "$cli" >/dev/null 2>&1 || continue
      v="$("$cli" --version 2>/dev/null | head -n 1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1 || true)"
      [ -z "$v" ] || { orca_version_from="the Orca CLI"; break; }
    done
  fi
  orca_version="${v:-$default_orca_version}"
  orca_version="${orca_version#v}"
  [ -n "$v" ] || orca_version_from="the recipe default: no Orca app or CLI found"
}

orca_app_version() { # orca_app_version <Orca.app>: its version, if it is Orca's bundle
  local pb=/usr/libexec/PlistBuddy plist="$1/Contents/Info.plist"
  [ "$("$pb" -c 'Print :CFBundleIdentifier' "$plist" 2>/dev/null)" = com.stablyai.orca ] \
    && "$pb" -c 'Print :CFBundleShortVersionString' "$plist" 2>/dev/null
}

# The refs to recreate on the Sprite, one "<object> <refname>" per line: local branches and
# tags, and origin's remote-tracking branches unless the Sprite fetches origin itself (pass
# "fetched"), which also leaves out those of branches deleted on origin since.
list_refs() { # list_refs <file> [fetched]
  local spaces=(refs/heads refs/tags)
  [ "${2:-}" = fetched ] || spaces+=(refs/remotes/origin)
  git -C "$repo_dir" for-each-ref --format='%(objectname) %(refname)' "${spaces[@]}" \
    | grep -v ' refs/remotes/origin/HEAD$' > "$1" || true
}

# When origin is a repository anyone can read, the Sprite fetches it from there and this
# computer sends only what origin lacks: a slow or lossy uplink cannot carry a whole bundle.
# It prints origin's tips that exist here, one per line, and fails when origin cannot be read
# without credentials (a private repository), so the whole repository is bundled instead.
origin_base() {
  [ -n "$repo_url" ] || return 1
  local tips
  tips="$(GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/echo SSH_ASKPASS=/bin/echo \
    git -C "$repo_dir" -c credential.helper= ls-remote --heads --tags "$repo_url" 2>/dev/null \
    | awk '{print $1}' | sort -u)" || return 1
  [ -n "$tips" ] || return 1
  printf '%s\n' "$tips" | while read -r sha; do
    git -C "$repo_dir" cat-file -e "${sha}^{commit}" 2>/dev/null && printf '%s\n' "$sha"
  done
  return 0
}

make_bundle() { # make_bundle <file> <refs-file> [base-tips-file]: an empty file when origin has it all
  local out rc=0 input
  input="$( { awk '{print $2}' "$2"; echo HEAD
              [ -z "${3:-}" ] || sed 's/^/^/' "$3"; } )"
  if [ -n "${3:-}" ] && [ "$(printf '%s\n' "$input" | git -C "$repo_dir" rev-list --count --stdin 2>/dev/null)" = 0 ] \
     && [ -z "$(printf '%s\n' "$input" | git -C "$repo_dir" rev-list --objects --stdin 2>/dev/null | head -n 1)" ]; then
    : > "$1"
    return 0
  fi
  out="$(printf '%s\n' "$input" | git -C "$repo_dir" bundle create "$1" --stdin 2>&1)" || rc=$?
  [ "$rc" = 0 ] || { printf '%s\n' "$out" >&2; log "error: could not bundle ${repo_dir}"; }
  return "$rc"
}

git_identity_file() {
  local n e
  n="$(git -C "$repo_dir" config user.name 2>/dev/null || true)"
  e="$(git -C "$repo_dir" config user.email 2>/dev/null || true)"
  { [ -z "$n" ] || printf 'export GIT_USER_NAME=%q\n' "$n"
    [ -z "$e" ] || printf 'export GIT_USER_EMAIL=%q\n' "$e"; } > "$1"
}

human_size() { LC_ALL=C awk -v b="$1" 'BEGIN { split("B KB MB GB", u); i = 1; while (b >= 1024 && i < 4) { b /= 1024; i++ } printf (i == 1 ? "%d %s" : "%.1f %s"), b, u[i] }'; }

push_file() { # push_file <name> <local> <remote>: copies one file to the Sprite, with retries
  # It streams over a short exec's stdin, not `fly sprites file push`, whose upload answers
  # HTTP 408 for a bundle of under 1 MB on a slow link. The size check catches a cut stream.
  local target="$1" src="$2" dest="$3" attempt=1 out size
  size="$(wc -c < "$src" | tr -d ' ')"
  while :; do
    out="$("$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --stdin --timeout 2m \
      -e "DEST=${dest}" -e "SIZE=${size}" \
      -- bash -c 'set -euo pipefail; umask 077; cat > "$DEST.part"
        got="$(wc -c < "$DEST.part")"
        [ "$got" = "$SIZE" ] || { rm -f "$DEST.part"; echo "got ${got} of ${SIZE} bytes" >&2; exit 1; }
        mv -f "$DEST.part" "$DEST"' < "$src" 2>&1)" && return 0
    if [ "$attempt" -ge 4 ]; then
      printf '%s\n' "$out" >&2
      log "error: could not upload ${src##*/} to ${target} after ${attempt} tries"
      return 1
    fi
    log "upload of ${src##*/} failed (try ${attempt} of 4); retrying in $((attempt * 5))s"
    sleep "$((attempt * 5))"
    attempt=$((attempt + 1))
  done
}

with_checkout() { # with_checkout <name> <remote-script> [fly exec args...]: sends the bundle
  local target="$1" remote="$2"
  shift 2
  local tmp rc=0 stamp size note dirty=0 base_url="" base_note=""
  tmp="$(umask 077; mktemp -d "${TMPDIR:-/tmp}/orca-sprites.XXXXXX")"
  # exit, not just clean up: a signal from Orca's timeout must not let the build continue
  # and print a recipe JSON after Orca gave up, which would orphan the Sprite.
  trap 'rm -rf "$tmp"; exit 143' TERM INT HUP
  if origin_base > "$tmp/base.txt"; then
    base_url="$repo_url"
    list_refs "$tmp/refs.txt" fetched
  else
    rm -f "$tmp/base.txt"
    list_refs "$tmp/refs.txt"
  fi
  if ! make_bundle "$tmp/repo.bundle" "$tmp/refs.txt" ${base_url:+"$tmp/base.txt"} \
     || ! git_identity_file "$tmp/identity.env"; then
    rm -rf "$tmp"
    trap - TERM INT HUP
    return 1
  fi
  size="$(wc -c < "$tmp/repo.bundle" | tr -d ' ')"
  [ -z "$base_url" ] || base_note="origin plus "
  note="$(git -C "$repo_dir" rev-parse --short HEAD) from ${base_note}this computer ($(human_size "$size"))"
  [ -z "$(git -C "$repo_dir" status --porcelain --untracked-files=no 2>/dev/null)" ] || dirty=1
  stamp="$(date +%s)-$RANDOM$RANDOM"
  # fly sprites exec -e splits on commas; every value below carries no comma. A value that
  # does is a local problem, so clean up the bundle before failing instead of leaving it.
  for pair in "BUNDLE_FILE=/tmp/orca-repo-${stamp}.bundle" "IDENTITY_FILE=/tmp/orca-identity-${stamp}.env" \
    "REFS_FILE=/tmp/orca-refs-${stamp}.txt" "BASE_URL=${base_url}" \
    "BUNDLE_SIZE=${size}" "BUNDLE_NOTE=${note}" "BUNDLE_DIRTY=${dirty}"; do
    if ! comma_free "${pair%%=*}" "${pair#*=}"; then
      log "error: ${pair%%=*} must not contain a comma (fly sprites exec -e splits on commas): ${pair#*=}"
      rm -rf "$tmp"
      trap - TERM INT HUP
      return 1
    fi
  done
  # The files go up first, in short retried execs, so the build below forwards no stdin:
  # flyctl reattaches a dropped exec only then, and the build runs for minutes.
  # An empty bundle means origin already has everything: there is nothing to send.
  if { [ "$size" != 0 ] && ! push_file "$target" "$tmp/repo.bundle" "/tmp/orca-repo-${stamp}.bundle"; } \
    || ! push_file "$target" "$tmp/refs.txt" "/tmp/orca-refs-${stamp}.txt" \
    || ! push_file "$target" "$tmp/identity.env" "/tmp/orca-identity-${stamp}.env"; then
    rm -rf "$tmp"
    trap - TERM INT HUP
    return 1
  fi
  "$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --no-stdin \
    -e "BUNDLE_FILE=/tmp/orca-repo-${stamp}.bundle" \
    -e "IDENTITY_FILE=/tmp/orca-identity-${stamp}.env" \
    -e "REFS_FILE=/tmp/orca-refs-${stamp}.txt" \
    -e "BASE_URL=${base_url}" \
    -e "BUNDLE_SIZE=${size}" \
    -e "BUNDLE_NOTE=${note}" \
    -e "BUNDLE_DIRTY=${dirty}" \
    "$@" \
    -- bash -lc "$remote" </dev/null >&2 || rc=$?
  rm -rf "$tmp"
  trap - TERM INT HUP
  return "$rc"
}

# The remote half of the checkout: it checks the uploaded bundle, installs Orca, fetches
# origin (when BASE_URL is set) and the bundle into the project root, recreates the refs,
# restores the Git identity, and records Claude Code's onboarding and project trust.
# Single-quoted with all $ left for the Sprite.
# shellcheck disable=SC2016
remote_build='set -euo pipefail
SECONDS=0
[ "$BUNDLE_SIZE" = 0 ] || [ "$(wc -c < "$BUNDLE_FILE" 2>/dev/null || echo 0)" = "$BUNDLE_SIZE" ] \
  || { echo "[sprites] error: the repository arrived incomplete ($(wc -c < "$BUNDLE_FILE" 2>/dev/null || echo 0) of $BUNDLE_SIZE bytes); try again" >&2; false; }
for tool in curl jq; do
  command -v "$tool" >/dev/null 2>&1 \
    || { echo "[sprites] error: $tool is not on the Sprite; the Sprites 2 base image should provide it" >&2; false; }
done
bundle_secs=$SECONDS
echo "[sprites] [2/5] Installing Orca $ORCA_VERSION on the Sprite (version from $ORCA_VERSION_FROM)" >&2
SECONDS=0
arch="$(uname -m | sed "s/x86_64/x64/; s/aarch64/arm64/")"
srv="$HOME/.orca-server"; srv_tgz="orca-server-linux-$arch.tar.gz"
srv_base="${ORCA_SERVER_BASE:-https://github.com/stablyai/orca/releases/download/v$ORCA_VERSION}"
srv_tmp="$(mktemp -d)"
installed=""
srv_code="$(curl -sSL -o "$srv_tmp/$srv_tgz" -w "%{http_code}" "$srv_base/$srv_tgz" 2>>/tmp/orca-server.log || true)"
if [ "$srv_code" = 200 ] \
   && curl -fsSL -o "$srv_tmp/sums" "$srv_base/orca-server-sha256sums.txt" 2>>/tmp/orca-server.log \
   && srv_sum="$(grep -E "^[0-9a-f]{64} [ *]([^ ]*/)?$srv_tgz\$" "$srv_tmp/sums" | head -n 1 | cut -c1-64)" \
   && [ -n "$srv_sum" ] && echo "$srv_sum  $srv_tmp/$srv_tgz" | sha256sum --check --quiet >>/tmp/orca-server.log 2>&1 \
   && rm -rf "$srv" && mkdir -p "$srv" "$HOME/.local/bin" \
   && tar -xzf "$srv_tmp/$srv_tgz" -C "$srv" --strip-components=1 2>>/tmp/orca-server.log \
   && ln -sfn "$srv/bin/orca-ide" "$HOME/.local/bin/orca-ide" \
   && ln -sfn "$srv/bin/orca-ide" "$HOME/.local/bin/orca" \
   && "$HOME/.local/bin/orca-ide" --version >>/tmp/orca-server.log 2>&1; then
  installed=server
else
  srv_why="HTTP $srv_code"; [ "$srv_code" != 200 ] || srv_why="it failed its checks"
  echo "[sprites]       could not install the server-only build ($srv_why); installing the desktop package instead" >&2
  tail -n 5 /tmp/orca-server.log >&2 || true
  rm -rf "$srv" "$HOME/.local/bin/orca-ide" "$HOME/.local/bin/orca"
fi
rm -rf "$srv_tmp"
if [ -z "$installed" ]; then
  curl -fsSL -o /tmp/orca.deb "https://github.com/stablyai/orca/releases/download/v$ORCA_VERSION/orca-ide_${ORCA_VERSION}_$(dpkg --print-architecture).deb" \
    || { echo "[sprites] error: could not download orca-ide $ORCA_VERSION. Set SPRITES_ORCA_VERSION to a released Orca version." >&2; false; }
  sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq >/tmp/orca-apt.log 2>&1
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq /tmp/orca.deb >>/tmp/orca-apt.log 2>&1 \
    || { tail -n 30 /tmp/orca-apt.log >&2; false; }
  rm -f /tmp/orca.deb
  mkdir -p "$HOME/.local/bin"
  ln -sfn "$(command -v orca-ide)" "$HOME/.local/bin/orca"
  installed=full
fi
case "$installed" in
  server) echo "[sprites]       done (${SECONDS}s, the server-only build)" >&2 ;;
  *) echo "[sprites]       done (${SECONDS}s, the desktop package)" >&2 ;;
esac
echo "[sprites] [3/5] Checking out $ORCA_REPO_REF at $BUNDLE_NOTE into $ORCA_PROJECT_ROOT (sent in ${bundle_secs}s)" >&2
if [ "${BUNDLE_DIRTY:-0}" = 1 ]; then echo "[sprites]       uncommitted changes stay on this computer; commit them to have them on the Sprite" >&2; fi
SECONDS=0
if [ -s "$IDENTITY_FILE" ]; then . "$IDENTITY_FILE"; fi
git init --quiet "$ORCA_PROJECT_ROOT"
cd "$ORCA_PROJECT_ROOT"
# Objects first: origin over the network of the Sprite, then what only this computer had.
# The refs file then sets the branches and tags (and, without BASE_URL, the remote-tracking
# branches) as they are locally.
if [ -n "${BASE_URL:-}" ]; then
  git fetch --quiet --force --no-tags "$BASE_URL" "+refs/heads/*:refs/remotes/origin/*" "+refs/tags/*:refs/orca-base/tags/*" \
    || { echo "[sprites] error: could not fetch $BASE_URL from the Sprite" >&2; false; }
fi
if [ "$BUNDLE_SIZE" != 0 ]; then
  git bundle unbundle "$BUNDLE_FILE" >/dev/null \
    || { echo "[sprites] error: the repository bundle does not apply (has origin changed since your last fetch? run git fetch and try again)" >&2; false; }
fi
while read -r obj ref; do
  [ -n "$ref" ] || continue
  git update-ref "$ref" "$obj" 2>/dev/null || echo "[sprites]       skipped $ref: $obj is not on the Sprite" >&2
done < "$REFS_FILE"
git for-each-ref --format="delete %(refname)" refs/orca-base | git update-ref --stdin
rm -f "$BUNDLE_FILE" "$REFS_FILE"
rm -f "$IDENTITY_FILE" 2>/dev/null || sudo -n rm -f "$IDENTITY_FILE" 2>/dev/null || true
if git show-ref --verify --quiet "refs/heads/$ORCA_REPO_REF"; then
  git switch --force --quiet "$ORCA_REPO_REF"
else
  git checkout --force --quiet --detach "$ORCA_REPO_REF"
fi
# A reused Sprite keeps the previous working tree: force it to the commit just fetched.
git reset --hard --quiet
if [ -n "${ORCA_REPO_URL:-}" ]; then
  if git remote get-url origin >/dev/null 2>&1; then
    git remote set-url origin "$ORCA_REPO_URL"
  else
    git remote add origin "$ORCA_REPO_URL"
  fi
  if [ -n "${ORCA_ORIGIN_HEAD:-}" ]; then git symbolic-ref refs/remotes/origin/HEAD "refs/remotes/$ORCA_ORIGIN_HEAD"; fi
  if git show-ref --verify --quiet "refs/remotes/origin/$ORCA_REPO_REF"; then git branch --quiet --set-upstream-to "origin/$ORCA_REPO_REF"; fi
fi
if [ -n "${GIT_USER_NAME:-}" ]; then git config --global user.name "$GIT_USER_NAME"; fi
if [ -n "${GIT_USER_EMAIL:-}" ]; then git config --global user.email "$GIT_USER_EMAIL"; fi
claude_json="$HOME/.claude.json"
[ -f "$claude_json" ] || echo "{}" > "$claude_json"
if jq -e . "$claude_json" >/dev/null 2>&1; then
  tmp="$(mktemp)"
  if jq --arg root "$ORCA_PROJECT_ROOT" ".hasCompletedOnboarding = true | .hasSeenAutoDefaultNudge = true | .projects = (.projects // {}) | .projects[\$root] = ((.projects[\$root] // {}) + {hasTrustDialogAccepted: true})" "$claude_json" > "$tmp"; then
    mv "$tmp" "$claude_json"
  else
    rm -f "$tmp"
  fi
fi
echo "[sprites]       done (${SECONDS}s, $(git rev-parse --short HEAD))" >&2'

# Waits for the orca serve listener on the Sprite. Single-quoted because $ORCA_PORT
# belongs to the Sprite.
# shellcheck disable=SC2016
remote_wait_port='wait_port() {
  for _ in $(seq 1 240); do
    [ "$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$ORCA_PORT/" 2>/dev/null)" != 000 ] && return 0
    sleep 0.25
  done
  return 1
}'

# --- create ---------------------------------------------------------------------------

new_sprite() {
  local target="$1" out rc=0 size=() size_note=""
  step_start 1 "Creating Sprite ${target} in ${org}"
  [ -z "$cpus" ] || { size+=(--max-cpus "$cpus"); size_note="${size_note} ${cpus} vCPU"; }
  [ -z "$ram_gb" ] || { size+=(--max-ram-gb "$ram_gb"); size_note="${size_note} ${ram_gb} GB RAM"; }
  [ -z "$disk_gb" ] || { size+=(--max-disk-gb "$disk_gb"); size_note="${size_note} ${disk_gb} GB disk"; }
  [ -z "$size_note" ] || log "size:${size_note}"
  # ${size[@]+…} keeps bash 3.2's `set -u` happy when no size was asked for.
  out="$("$fly_bin" sprites create -j --skip-console -o "$org" --label "orca-recipe:${recipe_id}" \
    ${size[@]+"${size[@]}"} "$target" 2>&1)" || rc=$?
  if [ "$rc" -ne 0 ]; then
    case "$out" in
      *"already exists"* | *"already in use"* | *"name is taken"*)
        log "Sprite ${target} already exists; reusing it"
        step_done
        return 0
        ;;
    esac
    printf '%s\n' "$out" | grep -v -e '^[[:space:]]*$' >&2 || true
    case "$out" in
      *[Uu]nauthori[sz]ed* | *"Invalid token"* | *"Not logged in"* | *"token expired"* | *"Token has expired"*)
        log "error: flyctl is not signed in. Run fly auth login, or set FLY_ACCESS_TOKEN where Orca starts."
        ;;
    esac
    return "$rc"
  fi
  sprite_created=1
  step_done
}

build_sprite() {
  local target="$1" args=()
  "$fly_bin" sprites config update -o "$org" "$target" --url-auth public >&2 \
    || die "could not give Sprite ${target} a public URL"
  args+=(-e "ORCA_VERSION=${orca_version}")
  args+=(-e "ORCA_VERSION_FROM=${orca_version_from}")
  args+=(-e "ORCA_REPO_REF=${repo_ref}")
  args+=(-e "ORCA_PROJECT_ROOT=${project_root}")
  [ -z "$repo_url" ] || args+=(-e "ORCA_REPO_URL=${repo_url}")
  [ -z "$origin_head" ] || args+=(-e "ORCA_ORIGIN_HEAD=${origin_head}")
  [ -z "$server_base" ] || args+=(-e "ORCA_SERVER_BASE=${server_base}")
  with_checkout "$target" "$remote_build" "${args[@]}" >&2
}

write_sprite_scripts() { # write_sprite_scripts <name> <url>: the service scripts, pushed to the Sprite
  local target="$1" public_url="$2" tmp
  tmp="$(umask 077; mktemp -d "${TMPDIR:-/tmp}/orca-sprites.XXXXXX")" \
    || { log "error: could not create a temporary directory for the service scripts"; return 1; }
  [ -n "$tmp" ] || { log "error: could not create a temporary directory for the service scripts"; return 1; }
  # The service runs the supervised server: no --recipe-json and no stdout redirect, so it
  # holds the listener instead of printing once and exiting.
  {
    printf '#!/bin/bash\n'
    printf '# Written by scripts/orca-vm/sprites.sh: the Sprite service http.\n'
    printf 'set -uo pipefail\n'
    printf 'export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"\n'
    printf 'exec orca serve --supervise --port %q --project-root %q --pairing-address %q\n' \
      "$port" "$project_root" "${public_url/https:\/\//wss://}"
  } > "$tmp/orca-serve.sh"
  cat > "$tmp/orca-keep-awake.sh" <<'AWAKE'
#!/bin/bash
# Written by scripts/orca-vm/sprites.sh: renew the Sprite keep-awake hold while an
# Orca agent is working, following the Sprites plugin's loop.
set -u
orca="$(command -v orca || echo "$HOME/.local/bin/orca")"
jq_bin="$(command -v jq || echo /usr/bin/jq)"
sprite_env="$(command -v sprite-env || echo /.sprite/bin/sprite-env)"
[ -x "$jq_bin" ] || exit 0
while :; do
  now="$(date +%s%3N)"
  if timeout 10 "$orca" worktree ps --limit 500 --json 2>/dev/null \
      | "$jq_bin" -e --argjson now "$now" '[.result.worktrees[]?.agents[]? | select(.state == "working" and .hasLivePty == true and $now - (.updatedAt // 0) < 1800000)] | length > 0' >/dev/null 2>&1 \
    && ! timeout 10 "$sprite_env" keep-awake status 2>/dev/null \
      | "$jq_bin" -e --argjson now "$now" '(.keep_awake_until_ms // 0) - $now > 60000' >/dev/null 2>&1; then
    timeout 10 "$sprite_env" keep-awake --for 90s >/dev/null 2>&1 || true
  fi
  sleep 15
done
AWAKE
  if ! "$fly_bin" sprites file push -o "$org" -s "$target" -p "$tmp/orca-serve.sh" "$serve_script" >&2; then
    log "error: could not upload ${serve_script} to ${target}"
    rm -rf "$tmp"
    return 1
  fi
  if ! "$fly_bin" sprites file push -o "$org" -s "$target" -p "$tmp/orca-keep-awake.sh" "$awake_script" >&2; then
    log "error: could not upload ${awake_script} to ${target}"
    rm -rf "$tmp"
    return 1
  fi
  if ! "$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward \
      -- bash -lc "sudo -n chown \"\$(id -un):\$(id -gn)\" ${serve_script} ${awake_script} && chmod 700 ${serve_script} ${awake_script}" >&2; then
    log "error: could not make the service scripts executable on ${target}"
    rm -rf "$tmp"
    return 1
  fi
  rm -rf "$tmp"
}

dump_service_logs() { # dump_service_logs <name> [service]
  "$fly_bin" sprites services logs -o "$org" -s "$1" "${2:-$service_name}" --no-tail 2>&1 \
    | tail -n 40 >&2 || true
}

wait_service_port() { # wait_service_port <name>: the supervised listener answers
  local target="$1"
  check_env_value "ORCA_PORT" "$port"
  "$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --timeout 120s \
    -e "ORCA_PORT=${port}" \
    -- bash -lc "set -euo pipefail; ${remote_wait_port}; wait_port" >&2
}

mint_pairing_code() { # mint_pairing_code <name> <url>: `orca pair` on the running service
  local target="$1" url="$2" address out rc=0
  address="${url/https:\/\//wss://}"
  check_env_value "ORCA_PAIRING_ADDRESS" "$address"
  out="$("$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --timeout 2m \
    -e "ORCA_PAIRING_ADDRESS=${address}" \
    -- bash -lc 'exec "$HOME/.local/bin/orca" pair --json --address "$ORCA_PAIRING_ADDRESS"' 2>/dev/null)" || rc=$?
  # Prints the pairing URL, or the parsed error message; the caller dumps the service logs.
  printf '%s' "$out" | pairing_url_from_result "$rc"
}

serve_sprite() { # serve_sprite <name> <url>: the supervised service, then its pairing code
  local target="$1" url="$2" pairing_url
  step_start 4 "Starting Orca on the Sprite"
  # A reused Sprite can still run the previous create's supervised server on the port. Stop
  # its services first; the http service cannot be removed, so stop it rather than
  # unregister it. Registering http below replaces the definition.
  "$fly_bin" sprites services stop -o "$org" -s "$target" "$awake_service_name" >/dev/null 2>&1 || true
  "$fly_bin" sprites services stop -o "$org" -s "$target" "$service_name" >/dev/null 2>&1 || true
  if ! write_sprite_scripts "$target" "$url"; then
    die "could not upload the service scripts to ${target}"
  fi
  if ! "$fly_bin" sprites services register -o "$org" -s "$target" "$service_name" \
      --port "$port" --protocol http --cwd "$remote_home" --restart always -- "$serve_script" >&2; then
    die "could not register the ${service_name} service on ${target}"
  fi
  if ! "$fly_bin" sprites config update -o "$org" "$target" --url-auth public >&2; then
    die "could not make Sprite ${target}'s URL public"
  fi
  if ! wait_service_port "$target"; then
    dump_service_logs "$target"
    die "orca serve did not answer on port ${port} after the ${service_name} service started"
  fi
  # The code must come from the live supervised server: the `--recipe-json` one-shot's
  # offer is bound to its own runtime and is refused once this server replaces it.
  if ! pairing_url="$(mint_pairing_code "$target" "$url")"; then
    dump_service_logs "$target"
    die "orca pair failed on ${target}: ${pairing_url}"
  fi
  if [ "$keep_awake" = 1 ]; then
    "$fly_bin" sprites services register -o "$org" -s "$target" "$awake_service_name" \
      --cwd "$remote_home" --restart always -- "$awake_script" >&2 \
      || log "warning: could not register the keep-awake service; the Sprite may sleep while an agent works"
  fi
  step_done
  printf '%s' "$pairing_url"
}

wait_postgres() { # wait_postgres <name>: the cluster answers on 127.0.0.1:5432
  local target="$1"
  "$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --timeout 180s \
    -- bash -lc "for i in \$(seq 1 120); do ${postgres_bin}/pg_isready -h 127.0.0.1 -p 5432 -q && exit 0; sleep 1; done; exit 1" >&2
}

start_postgres() { # start_postgres <name>: register the cluster's service, then wait for it
  local target="$1"
  log "starting Postgres on ${target}"
  # sprite-services.sh writes the wrapper, so this runs after the checkout's setup.
  "$fly_bin" sprites services register -o "$org" -s "$target" "$postgres_service_name" \
    --cwd "$remote_home" --restart always -- "$postgres_script" >&2 \
    || { log "error: could not register the ${postgres_service_name} service on ${target}"; return 1; }
  wait_postgres "$target" && return 0
  dump_service_logs "$target" "$postgres_service_name"
  return 1
}

on_sprite() { # on_sprite <script>: runs bash on the Sprite in the checkout, stdin passed
  check_env_value "PROJECT_ROOT" "$project_root"
  "$fly_bin" sprites exec -o "$org" -s "$name" --no-port-forward --stdin \
    -e "PROJECT_ROOT=${project_root}" -- bash -lc "set -euo pipefail; cd \"\$PROJECT_ROOT\"; $1"
}

# Like on_sprite with no stdin, so flyctl reattaches the exec if the connection drops: for
# the long steps that need no input.
on_sprite_no_stdin() { # on_sprite_no_stdin <script>
  check_env_value "PROJECT_ROOT" "$project_root"
  "$fly_bin" sprites exec -o "$org" -s "$name" --no-port-forward --no-stdin \
    -e "PROJECT_ROOT=${project_root}" -- bash -lc "set -euo pipefail; cd \"\$PROJECT_ROOT\"; $1" </dev/null
}

prepare_checkout() { # prepare_checkout <name>: the checkout's own setup, after the checkout
  local target="$1"
  # Both run from the checkout, so an older branch without them fails here, not silently.
  log "installing Node, pnpm, dependencies and Postgres on ${target}"
  on_sprite_no_stdin './scripts/orca-vm/sprite-services.sh' >&2 \
    || die "the workspace setup failed (does the checked-out branch have scripts/orca-vm/sprite-services.sh?)"
  log "parking origin on ${target} until Git is signed in (run scripts/orca-vm/sprite-git-login.sh there)"
  on_sprite_no_stdin './scripts/orca-vm/sprite-git-login.sh --park' >&2 \
    || die "could not park the origin remote (does the checked-out branch have scripts/orca-vm/sprite-git-login.sh?)"
  # Agent tooling and skills only warn on failure and keep the Sprite.
  # shellcheck source=scripts/orca-vm/agent-tooling.sh
  . "$(dirname "$0")/agent-tooling.sh"
  install_agent_tooling on_sprite "$target"
}

emit_result() { # emit_result <name> <url> <project-root>: the pairing code is on stdin
  node -e '
    const [name, org, url, projectRoot] = process.argv.slice(1);
    let code = "";
    try { code = require("node:fs").readFileSync(0, "utf8").trim(); } catch {}
    if (code === "") {
      console.error("[sprites] error: no pairing code to emit");
      process.exit(1);
    }
    if (typeof projectRoot !== "string" || projectRoot === "") {
      console.error("[sprites] error: no project root to emit");
      process.exit(1);
    }
    process.stdout.write(JSON.stringify({
      schemaVersion: 1,
      pairingCode: code,
      projectRoot,
      userData: { provider: "fly-sprites-2", resourceId: name, org, url },
    }) + "\n");
  ' "$1" "$org" "$2" "$3"
}

cleanup() {
  [ "$ok" = 1 ] && return 0
  [ -n "$name" ] || return 0
  # A Sprite this run only reused already holds a database and maybe uncommitted work, so
  # a failed retry leaves it for the user instead of deleting it.
  if [ "$sprite_created" != 1 ]; then
    log "create failed; keeping Sprite ${name}: this run did not create it"
    return 0
  fi
  log "create failed; destroying ${name}"
  destroy_sprite "$name" || true
}

ensure_swap() { # ensure_swap <name>: optional swapfile on the durable root, kept across boots
  local target="$1"
  if [ -z "$swap_gb" ]; then return 0; fi
  log "swap: ${swap_gb} GiB at /swapfile"
  check_env_value "SWAP_GB" "$swap_gb"
  "$fly_bin" sprites exec -o "$org" -s "$target" --no-port-forward --timeout 5m \
    -e "SWAP_GB=${swap_gb}" \
    -- bash -lc 'set -euo pipefail
if ! swapon --show=NAME --noheadings 2>/dev/null | grep -qx /swapfile; then
  sudo -n swapoff /swapfile 2>/dev/null || true
  sudo -n rm -f /swapfile
  sudo -n fallocate -l "${SWAP_GB}G" /swapfile \
    || sudo -n dd if=/dev/zero of=/swapfile bs=1M count="$((SWAP_GB * 1024))" status=none
  sudo -n chmod 600 /swapfile
  sudo -n mkswap /swapfile >/dev/null
  sudo -n swapon /swapfile
fi
grep -qs "^/swapfile[[:space:]]" /etc/fstab \
  || printf "/swapfile none swap sw 0 0\n" | sudo -n tee -a /etc/fstab >/dev/null
swapon --show' >&2 \
    || { log "error: could not enable ${swap_gb} GiB of swap on ${target}"; return 1; }
}

create() {
  need_fly
  need_node
  check_fly_version
  resolve_org
  resolve_keep_awake
  log "using the Sprites organization ${org}"
  local create_started
  create_started="$(date +%s)"
  local instance_id="${ORCA_VM_INSTANCE_ID:-}"
  if [ -z "$instance_id" ]; then
    instance_id="$(date +%s)-$RANDOM"
    log "warning: ORCA_VM_INSTANCE_ID is not set, so this Sprite name cannot be derived again; destroy it by hand if create fails"
  fi
  resolve_repo
  name="$(sprite_name_for "$instance_id")"
  trap cleanup EXIT

  local existing url pairing_url
  existing="$(sprite_url "$name")"
  if [ -n "$existing" ]; then
    log "[1/5] Reusing Sprite ${name} in ${org}"
  else
    new_sprite "$name"
  fi
  record_sprite "$name" "" "1"

  ensure_swap "$name" || die "could not enable ${swap_gb} GiB of swap on ${name}"

  build_sprite "$name"
  url="$(sprite_url "$name")"
  local tries=0
  while [ -z "$url" ] && [ "$tries" -lt 5 ]; do
    tries=$((tries + 1))
    sleep 2
    url="$(sprite_url "$name")"
  done
  [ -n "$url" ] || die "no URL for Sprite ${name}"

  pairing_url="$(serve_sprite "$name" "$url")"
  record_sprite "$name" "$url" ""
  prepare_checkout "$name"
  start_postgres "$name" || die "Postgres did not answer on the Sprite"

  log "[5/5] Ready in $(( $(date +%s) - create_started ))s: ${url}"
  log "Next: sign Claude in on this Sprite. Settings > Host: this workspace's VM > Accounts > Claude > Add Account"
  # Emit before ok=1: if the result cannot be printed, cleanup destroys the Sprite rather
  # than leave one Orca never learned about.
  printf '%s' "$pairing_url" | emit_result "$name" "$url" "$project_root" \
    || die "could not print the recipe result for ${name}"
  ok=1
}

# --- suspend, resume, destroy ---------------------------------------------------------

suspend() {
  need_fly
  need_node
  read_payload
  resolve_name
  local stop_flags=()
  case "${SPRITES_SUSPEND_MODE:-suspend}" in
    cold) stop_flags=(--cold) ;;
    suspend | '') stop_flags=(--suspend) ;;
    *) die "SPRITES_SUSPEND_MODE must be suspend or cold, not ${SPRITES_SUSPEND_MODE}" ;;
  esac
  log "stopping ${name} (${stop_flags[0]})"
  local out rc=0
  out="$("$fly_bin" sprites stop -o "$org" -s "$name" "${stop_flags[@]}" -y 2>&1)" || rc=$?
  if [ "$rc" -ne 0 ]; then
    case "$out" in
      *"not running"* | *"already stopped"* | *"is stopped"*)
        log "${name} is already stopped"
        ;;
      *)
        printf '%s\n' "$out" | grep -v -e '^[[:space:]]*$' >&2 || true
        die "could not stop ${name}"
        ;;
    esac
  fi
  printf '{"ok":true}\n'
}

resume_project_root() { # the create-time project root from the lifecycle payload
  local root
  root="$(payload_field payload_result projectRoot)"
  [ -n "$root" ] || root="$(payload_field payload_top projectRoot)"
  [ -n "$root" ] || root="$(state_value projectRoot)"
  [ -n "$root" ] || root="${SPRITES_PROJECT_ROOT:-}"
  if [ -z "$root" ]; then return 1; fi
  printf '%s' "$root"
}

resume() {
  need_fly
  need_node
  read_payload
  resolve_name
  local url pairing_url project_root start_out rc=0
  url="$(sprite_url "$name")"
  [ -n "$url" ] || die "Sprite ${name} no longer exists in ${org}"
  project_root="$(resume_project_root)" \
    || die "no recipeResult.projectRoot in the lifecycle payload; set SPRITES_PROJECT_ROOT to resume ${name}"
  log "waking ${name}"
  # An HTTP request may already have woken the Sprite; starting it then is still success.
  start_out="$("$fly_bin" sprites start -o "$org" -s "$name" 2>&1)" || rc=$?
  if [ "$rc" -ne 0 ]; then
    case "$start_out" in
      *"already running"* | *"is running"* | *"already started"*)
        log "${name} is already running"
        ;;
      *)
        printf '%s\n' "$start_out" | grep -v -e '^[[:space:]]*$' >&2 || true
        die "could not start ${name}"
        ;;
    esac
  fi
  # Suspended memory keeps the listener; a cold boot needs the service running again.
  "$fly_bin" sprites services start -o "$org" -s "$name" "$service_name" >/dev/null 2>&1 || true
  # Postgres comes back with the function, not with Orca: a failed start must not lose the
  # pairing code, so it warns instead of failing the resume. Registering replaces an
  # existing service, so this also repairs a Sprite where the service was never registered;
  # on a Sprite without the scripts, registration fails at once and only warns.
  start_postgres "$name" \
    || log "warning: Postgres is not running on ${name}; run scripts/orca-vm/sprite-services.sh there"
  ensure_swap "$name" || log "warning: could not re-enable swap on ${name}"
  if ! wait_service_port "$name"; then
    dump_service_logs "$name"
    die "orca serve did not answer on port ${port} within 60 s after waking ${name}"
  fi
  # Mint from the live service, exactly as create does; a suspended server resumes with its
  # runtime, so this is the same code path as a fresh create.
  if ! pairing_url="$(mint_pairing_code "$name" "$url")"; then
    dump_service_logs "$name"
    die "orca pair failed on ${name}: ${pairing_url}"
  fi
  record_sprite "$name" "$url" ""
  printf '%s' "$pairing_url" | emit_result "$name" "$url" "$project_root" \
    || die "could not print the recipe result for ${name}"
}

destroy() {
  need_fly
  need_node
  read_payload
  resolve_name
  destroy_sprite "$name"
  printf '{"ok":true}\n'
}

# --- dispatch -------------------------------------------------------------------------

case "$phase" in
  create) create ;;
  suspend) suspend ;;
  resume) resume ;;
  destroy) destroy ;;
  *) die "unknown phase ${phase}" ;;
esac
