#!/usr/bin/env bash
# Run once in a workspace terminal on a Sprite made by the orca.yaml `sprites` recipe
# (scripts/orca-vm/sprites.sh).
# Signs gh in to GitHub, makes it Git's credential helper, then restores the `origin`
# remote the recipe parked and fetches. Every workspace on the Sprite shares the
# checkout's Git config, so once is enough.
#
# It asks for a fine-grained GitHub token scoped to this repository only (Contents: read
# and write) at a hidden prompt, or reads one from stdin. The Sprite's public URL is
# guarded only by the pairing code, so a repository-scoped token limits what a leaked
# Sprite exposes. Press Enter at the prompt, or pass --web, for gh's browser sign-in
# instead, which can reach every repository your account can.
#
# --park is what the recipe's create runs: Orca's environment check fails on an
# unreachable remote but only warns when none is configured, so it hides `origin` until
# Git is signed in. It renames the remote.origin section (the origin/* refs stay) and
# moves every branch upstream, pushRemote and remote.pushDefault naming origin aside.
set -euo pipefail

park() {
  local key
  # Parking twice without a sign-in in between (a re-created checkout on a reused Sprite)
  # would merge two remote.origin sections; the current origin is the one to keep.
  if git config --get parked-remote.origin.url >/dev/null 2>&1; then
    git config --remove-section parked-remote.origin
  fi
  if git config --get remote.origin.url >/dev/null; then
    git config --rename-section remote.origin parked-remote.origin
  fi
  # get-regexp exits 1 when nothing matches, such as a checkout with no upstreams.
  { git config --local --name-only --get-regexp '^(branch\..*\.(remote|pushremote)|remote\.pushdefault)$' 2>/dev/null || true; } \
    | while IFS= read -r key; do
      if [ "$(git config --local --get "$key")" = origin ]; then
        if ! git config --local --get-all parked-remote.keys 2>/dev/null | grep -qxF "$key"; then
          git config --local --add parked-remote.keys "$key"
        fi
        git config --local --unset "$key"
      fi
    done
}

restore() {
  local key
  if git config --get parked-remote.origin.url >/dev/null; then
    git config --rename-section parked-remote.origin remote.origin
    echo "restored origin: $(git remote get-url origin)"
  fi
  if git config --local --get-all parked-remote.keys >/dev/null; then
    git config --local --get-all parked-remote.keys | while IFS= read -r key; do
      git config --local "$key" origin
    done
    git config --local --remove-section parked-remote
  fi
}

sign_in() {
  local web="$1" token=""
  if [ "$web" = 0 ]; then
    if [ -t 0 ]; then
      read -rsp 'Fine-grained GitHub token for this repository (Enter for browser sign-in): ' token
      echo >&2
    else
      IFS= read -r token || true
    fi
  fi
  if [ -n "$token" ]; then
    printf '%s\n' "$token" | gh auth login --hostname github.com --git-protocol https --with-token
  else
    gh auth login --hostname github.com --git-protocol https --web
  fi
}

web=0
case "${1:-}" in
  --park) park; exit 0 ;;
  --web) web=1 ;;
  '') ;;
  *) echo "usage: $0 [--web | --park]" >&2; exit 2 ;;
esac

if gh auth status --hostname github.com >/dev/null 2>&1; then
  echo "gh is already signed in; run gh auth logout first to switch to another token" >&2
else
  sign_in "$web"
fi
gh auth setup-git --hostname github.com
restore
git fetch origin
