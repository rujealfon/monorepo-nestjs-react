# shellcheck shell=bash
# agent-tooling.sh: sourced by sprites.sh after `create`, to set up the coding agents on
# the new Sprite. It needs the caller's `log` function.
#
# install_agent_tooling <run> <name>: <run> names the caller's function that runs a bash
# script string in the environment's checkout, passing stdin through. It installs, latest
# versions:
#  - OpenCode 2 (npm @opencode/cli in ~/.local; replaces a 1.x opencode-ai);
#  - the Detective Crew agents for Claude Code and OpenCode (npx
#    @rujealfon/detective-crew-agents; not for Codex, whose set includes ~/.codex/AGENTS.md,
#    which the Sprite image fills with its own guidance);
#  - ccstatusline as Claude Code's status line, with the settings in
#    ccstatusline-settings.json beside this script, through ~/.claude/ccstatusline-wrapper.sh,
#    which also feeds Orca's status reporter. It replaces an empty status line, a bare
#    ccstatusline, or Orca's own hook, and keeps any other;
#  - Claude Code settings: Concise output style, fullscreen TUI, auto-memory off,
#    auto-compact on, no commit, PR or session-URL attribution;
#  - the agent-badges Claude Code plugin;
#  - the playwright MCP server (headless Chromium, installed with the MCP's own Playwright)
#    for both Claude Code and OpenCode.
# Then it copies this computer's ~/.agents/skills and ~/.claude/skills (the symlinks into
# ~/.agents/skills and other skill folders, but not Claude's synced/ store) to the
# environment's home, beside the skills its image ships. Each part only warns on failure.

# Runs in the environment; stdin carries ccstatusline-settings.json.
# OpenCode 2 prints "opencode v2.3.0"; OpenCode 1 prints a bare "1.18.29".
agent_tooling_script='opencode_major() { "$1" --version 2>/dev/null | grep -oE "[0-9]+\.[0-9]+" | head -1 | cut -d. -f1; }
  if [ "$(opencode_major "$HOME/.local/bin/opencode")" != 2 ]; then
    npm uninstall --global --prefix "$HOME/.local" --silent opencode-ai
    npm install --global --prefix "$HOME/.local" --silent @opencode/cli@latest
  fi
  export PATH="$HOME/.local/bin:$PATH"
  echo "OpenCode: $(opencode --version)"
  # Exits nonzero when it preserves an existing config it does not recognize; keep going.
  npx --yes @rujealfon/detective-crew-agents@latest --tool claude --tool opencode </dev/null \
    || echo "warning: the Detective Crew installer exited $?; see its output above" >&2
  command -v ccstatusline >/dev/null || npm install --global --prefix "$HOME/.local" --silent ccstatusline@latest
  cfg="$HOME/.config/ccstatusline/settings.json"
  mkdir -p "${cfg%/*}"; cat >"$cfg"
  mkdir -p "$HOME/.claude"
  cat >"$HOME/.claude/ccstatusline-wrapper.sh" <<\WRAPPER
#!/bin/sh
# Claude Code status line: render with ccstatusline, and keep feeding the
# Orca agent-hooks rate-limit reporter that otherwise owns this slot.
payload=$(cat)
[ -n "$payload" ] || exit 0

orca_reporter="${HOME}/.orca/agent-hooks/claude-statusline.sh"
if [ -n "${HOME}" ] && [ -f "$orca_reporter" ] && [ -r "$orca_reporter" ]; then
  printf "%s" "$payload" | /bin/sh "$orca_reporter" >/dev/null 2>&1
fi

cc_bin="${HOME}/.local/bin/ccstatusline"
[ -x "$cc_bin" ] || cc_bin=ccstatusline
printf "%s" "$payload" | "$cc_bin"
WRAPPER
  chmod +x "$HOME/.claude/ccstatusline-wrapper.sh"
  node -e "const fs=require(\"fs\"),p=process.env.HOME+\"/.claude/settings.json\";
    let s={};try{s=JSON.parse(fs.readFileSync(p,\"utf8\"))}catch(e){if(e.code!==\"ENOENT\")throw e}
    const w=process.env.HOME+\"/.claude/ccstatusline-wrapper.sh\",c=String(s.statusLine?.command??\"\");
    if(!c||c===\"ccstatusline\"||c.includes(\"agent-hooks/claude-statusline\"))
      s.statusLine={type:\"command\",command:w,padding:0,refreshInterval:10};
    Object.assign(s,{outputStyle:\"Concise\",tui:\"fullscreen\",autoMemoryEnabled:false,autoCompactEnabled:true,
      attribution:{...s.attribution,commit:\"\",pr:\"\",sessionUrl:false}});
    fs.mkdirSync(require(\"path\").dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(s,null,2)+\"\\n\")"
  claude plugin install agent-badges --marketplace rujealfon/claude-agent-badges \
    || echo "warning: installing the agent-badges plugin failed" >&2
  sudo -n true 2>/dev/null && deps=--with-deps || deps=
  npx --yes --package @playwright/mcp@latest playwright install $deps chromium \
    || echo "warning: installing Chromium for the playwright MCP failed" >&2
  playwright_mcp="npx -y @playwright/mcp@latest --isolated --headless --browser chromium"
  claude mcp get playwright >/dev/null 2>&1 || claude mcp add --scope user playwright -- $playwright_mcp
  opencode mcp add --global playwright -- $playwright_mcp'

# skills_archive: a tar.gz of the local skill folders on stdout, symlinks kept as links.
# COPYFILE_DISABLE stops macOS tar adding ._ metadata files.
skills_archive() {
  local paths=() p
  for p in .agents/skills .claude/skills; do [ -d "${HOME}/${p}" ] && paths+=("$p"); done
  [ "${#paths[@]}" -gt 0 ] || return 1
  (cd "$HOME" && COPYFILE_DISABLE=1 tar -czf - --exclude .DS_Store --exclude .claude/skills/synced "${paths[@]}")
}

install_agent_tooling() {
  local run="$1" name="$2"
  log "installing OpenCode, the Detective Crew agents, ccstatusline, agent-badges and the MCP servers on ${name}"
  "$run" "$agent_tooling_script" <"$(dirname "${BASH_SOURCE[0]}")/ccstatusline-settings.json" >&2 \
    || log "warning: installing the agent tooling failed; ${name} is kept"
  if skills_archive >/dev/null 2>&1; then
    log "copying ~/.agents/skills and ~/.claude/skills to ${name}"
    # --keep-directory-symlink: an Upstash Box links ~/.claude into /workspace/home.
    skills_archive \
      | "$run" 'tar -xzf - -C "$HOME" --keep-directory-symlink --warning=no-unknown-keyword' >&2 \
      || log "warning: copying the skills failed; ${name} is kept"
  fi
}
