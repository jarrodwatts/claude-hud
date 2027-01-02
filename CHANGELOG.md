# Changelog

All notable changes to Claude HUD will be documented in this file.

## [Unreleased]

### Changed
- Running tools and subagents now show `◌` instead of `◐`, so `◐` only means medium effort, as in Claude Code (#942).

## [0.24.0] - 2027-01-02

### Changed
- Effort symbols now match the ones Claude Code shows in its `/model` picker: `○` low, `◐` medium, `●` high, `◉` xhigh, `◈` max. Before, medium to max used `◔` `◑` `◕` `●`, so `●` meant max in the HUD but high in Claude Code. Thanks to @rnoblecodes (#942).

## [0.23.2] - 2027-01-02

### Fixed
- Token counts from 999,500 to 999,999 now show as `1.0M` instead of `1000k`, and sizes just under the next unit show as `1.0 GB` instead of `1024 MB` (and `1.0 MB` instead of `1024 KB`). Thanks to @dylanpulver (#939).

## [0.23.1] - 2026-12-30

### Fixed
- With `gitStatus.showFileStats` on, new files and renames added with `git add -N` are now counted and listed. Before, the branch showed `*` for them, but the file counts and the changed-files line left them out.

## [0.23.0] - 2026-12-17

### Added
- `display.usageCautionThreshold` adds a caution band to usage bars and percentages below the warning one, in `colors.usageCaution` (default yellow). With `colors.usage` green and `colors.usageWarning` 208 it gives green, yellow, orange and red at 0, 50, 75 and 90. `0` (the default) keeps three bands, so nothing changes unless it is set. Thanks to @roeiba (#928).
- `display.showAgentCount` and `display.showWorkflowCount` add this session's running subagents and workflows to the first line, e.g. `Agents: 2 │ Workflows: 1`, zero included. An agent runs from its launch until its result (foreground) or completion notice (background); a workflow until its completion notice; either ends early when a `TaskStop` of it succeeds. Every running one counts, not only the latest few the agents line shows, and one open for over 12 hours no longer does. `projectLineOrder` places them as `agentCount` and `workflowCount`. Off by default. Thanks to @roeiba (#927).

## [0.22.0] - 2026-12-06

### Added
- `display.promptCacheFormat: "relative"` shows the prompt cache's time left instead of its expiry clock time, e.g. `Cache ⏱ 4m`, or `Cache ⏱ 35s` in the last minute. The warning colour and `expired` are unchanged. Pair it with `statusLine.refreshInterval` so it keeps ticking between turns. The default stays `absolute` (#915).

### Changed
- The session duration now uses the same text-form `⏱` as the cache segment, with one space: `⏱ 17m | Cache ⏱ until 10:53 PM`. It used the emoji-form `⏱️` with two spaces, which some terminals drew wider (#916).

## [0.21.0] - 2026-12-05

### Added
- `display.usageWarningThreshold` (default 75) and `display.usageCriticalThreshold` (default 90) set the percentages at which usage bars and percentages turn the warning and critical colours, like the context thresholds. Set them to 70 and 85 to go amber and red sooner. Pace still raises the colour. Defaults are unchanged. Thanks to @KennethWKZ (#910).
- `display.showLastTurnTokens` shows the tokens used since your last prompt, e.g. `Last turn 48k`. It sits with the `display.showSessionTokens` summary, or on its own last line when that is off. Off by default (#912).

## [0.20.0] - 2026-12-05

### Changed
- In bar mode, the 5-hour usage bar is now labeled `5h` when the Weekly or a model window is shown beside it: `Usage 5h ██░░ 6% … | Weekly ███░ 33% …`. With only the 5-hour bar, the line is unchanged. Compact layout and stacked bar rows are unchanged (#897).

## [0.19.1] - 2026-12-04

### Fixed
- With `display.contextValue` set to `both`, the context value no longer puts Claude Code's percent over the full `context_window_size` when Claude Code measured that percent against its smaller auto-compact window. It showed `18% (86k/1.0M)`; it now shows `18% (86k)`. Set `display.autoCompactWindow` to your window size to see the ratio (#905).

## [0.19.0] - 2026-12-04

### Added
- `gitStatus.protectedBranches` flags branches you want to be careful on. Set it to `["main", "master"]` and those branches show as `git:(🚨main🚨)` in the critical color. Empty by default. Thanks to @vz3 (#902).

## [0.18.0] - 2026-12-03

### Added
- Brazilian Portuguese labels: set `language` to `pt-BR` (#899).

## [0.17.2] - 2026-12-01

### Fixed
- In a forked session, a background agent that finished before the fork no longer stays shown as running. The completion notice in a task-notification user turn now marks it done. Thanks to @xmw9160 (#893).

## [0.17.1] - 2026-11-30

### Fixed
- On the tools line, a running Bash command is now cut from the start instead of shortened like a file path, so the program name stays visible: `git -C /home/me/project status` shows as `git -C /home/me/p...` instead of `.../project status`. Thanks to @konsailabs (#890).

## [0.17.0] - 2026-11-29

### Added
- In the compact layout, `projectLineOrder` can move the `display.showCompactions` count. List `compactions`: for example `["model", "compactions"]` puts it right after the model and context bar. Left out, it stays where it was. Thanks to @C0DECHEF (#885).

## [0.16.0] - 2026-11-29

### Added
- `compactions` can be listed in `elementOrder`, so `display.mergeGroups` can put the `display.showCompactions` count on another row, for example beside context and usage. Left out, it stays on its own last line as before. Thanks to @C0DECHEF (#885).

## [0.15.5] - 2026-11-23

### Fixed
- `projectLineOrder` keeps the segments you list next to each other. Before, a part you can't order, such as `Usage` in the compact layout, could end up between them, so `cost` showed after `Usage`. Thanks to @j0hanz (#877).

## [0.15.4] - 2026-11-20

### Fixed
- Declining an MCP tool call at the permission prompt no longer marks that server with `⚠`. A real error still does. Thanks to @plttn (#873).

## [0.15.3] - 2026-11-10

### Added
- `display.weeklyCostPeriod` option. Set it to a weekday such as `"monday"` and `Week $…` counts calendar weeks: it clears at 00:00 local time on that day instead of when the 7-day quota window rolls over, so it also shows with an API key. The `Weekly` usage bar still follows the quota window. `"quota"` by default (#867).

## [0.15.2] - 2026-11-08

### Added
- `display.authUserFullEmail` option. With `showAuthUser` on, the HUD shows your whole email address instead of the part before `@`. Set `authUserLength` to `0` too, or the address is cut to 8 characters. Off by default (#864).

## [0.15.1] - 2026-11-03

### Fixed
- A symlink in `rules/` that points outside the folders the HUD may read no longer hides the whole rules count. Only that link is skipped; the other rules are still counted. Thanks to @yx64 (#857).
- The changed-files line lists files in the order git prints them. This is what 0.15.0 already showed; the code no longer claims to sort newest first (#857).

## [0.15.0] - 2026-11-02

### Security
- A repository's own git config can no longer run a command when you open Claude Code in it. In 0.14.2 and earlier, a booby-trapped repo could do this through a partial clone's automatic fetch, or through a filter driver whose name git couldn't be told to skip. Git now never reaches the network for the HUD, and the HUD skips git for a repo whose filters it can't switch off. Thanks to @yx64 (GHSA-f7gq-pcm8-rxr4) and @mrthankyou (GHSA-25hg-g83m-4w35) for reporting these privately.

### Changed
- `/hud` replaces `/claude-hud:setup` and `/claude-hud:configure`. Ask Claude to set the HUD up, show or change a setting (with a preview first), check what's wrong, or prepare a bug report with private details removed.
- The HUD now runs straight from its TypeScript source and needs Node.js 22.18 or newer. On older Node, the status line shows one line asking you to type `/hud`, which helps you upgrade. Bun can still launch it.
- The HUD's code runs in a locked-down Node process that can't start other programs or write outside its own folder. One small, separately reviewed file runs git and the other programs the HUD needs.
- A config value the HUD can't use now shows one line ending in `/hud`, instead of being silently ignored.

## [0.14.2] - 2026-11-02

### Fixed
- The HUD now finds the plugin when `CLAUDE_CODE_PLUGIN_CACHE_DIR` moves Claude Code's plugin folder. Before, the status line was empty or ran an old install left in the default location. If you set this variable, run `/claude-hud:setup` again once to refresh the launcher it copied (#838).

## [0.14.1] - 2026-10-31

### Fixed
- On Windows, Ctrl+click on the project name or a changed file now opens paths with non-ASCII characters, such as `D:\桌面\project`. Windows decoded the percent-encoded link with the system code page and opened nothing (#839, #840).

## [0.14.0] - 2026-10-30

### Added
- `display.showLaunchDir` option. Once Claude moves deeper than `pathLevels` shows, the project path starts with the directory Claude Code was launched in, e.g. `my-repo › src`. Off by default (#835, #836).

## [0.13.1] - 2026-10-26

### Fixed
- Session names, the Claude Code version, output style, effort, model and advisor names, the advisor override, scoped usage labels, failing MCP server names, the auth user, and jj labels no longer cut an emoji or flag in half when they hit their length cap (#830).

## [0.13.0] - 2026-10-24

### Added
- `cost` can now be placed in `elementOrder`. Listed there, the cost segment leaves the first line and becomes its own element, so a `display.mergeGroups` group can show it beside context and usage. Left out (the default), it stays on the first line as before (#827, #828).

### Fixed
- Tasks deleted with `TaskUpdate` no longer count toward todo progress (#826).

## [0.12.1] - 2026-10-21

### Fixed
- Recent Claude Code versions log `api-request-blob` lines that repeat earlier tool calls. These no longer make finished tools show as running, count tasks twice, or reset agents to `(<1s)` (#820, #821).
- Truncated labels (todos, agent descriptions, tool names, file paths, skill and MCP names, added dirs, `--extra-cmd` and external usage labels) no longer cut an emoji or accented letter in half (#822, #823).

## [0.12.0] - 2026-10-19

### Added
- `display.showAgentEffort` option to show each subagent's reasoning effort next to its model in the agents line, e.g. `◐ code-reviewer [haiku-4.5 ◔ medium]`, read from the subagent's own transcript (#815).

### Fixed
- Options that read the transcript (tools, agents, todos, config counts, session tokens, and others) no longer reread the whole file on every render. Each run picks up where the last left off, so a long session's HUD no longer slows down and then disappears once the transcript reaches hundreds of MB (#816).

## [0.11.3] - 2026-10-16

### Fixed
- Background agents whose completion notice is logged as a queued command (seen in forked or resumed sessions) no longer stay `◐` running after they finish (#810).

## [0.11.2] - 2026-10-13

### Fixed
- The context bar no longer drops to 0% mid-response behind gateways that write all-zero usage for thinking blocks; it keeps the last real size (#809).

## [0.11.1] - 2026-10-12

### Security
- Git status no longer runs commands that a repository's own config names. A directory whose `.git/config` (or a file it includes, or a submodule's config) set `core.fsmonitor` or a filter driver could run any command as you on every render ([GHSA-fq7j-8hxj-jfqh](https://github.com/jarrodwatts/claude-hud/security/advisories/GHSA-fq7j-8hxj-jfqh)). Filters from your global or system config, such as git-lfs, still run.

### Changed
- Uncommitted changes inside a submodule no longer mark the repository dirty; a submodule moved to a new commit still does.

## [0.11.0] - 2026-10-12

### Added
- A `sessionTokens` element, so `elementOrder`, `display.mergeGroups`, and `display.rightAlign` can place the `display.showSessionTokens` summary, for example on the first line. It isn't in the default order: left out, the summary keeps its own last line (#808).

### Fixed
- Fork agents whose completion notice has no `<tool-use-id>` no longer stay `◐` running after they finish (#798, #799).
- Input that stalls partway through stdin no longer keeps the HUD waiting until Claude Code closes the pipe (#801, #805).
- Two sessions updating the daily and weekly cost ledger at the same moment no longer drop one session's baseline (#800, #802).
- Line diffs come from `git diff-index`, which never writes the index, so a timed-out render can't leave `.git/index.lock` behind. `--no-optional-locks` didn't stop `git diff` from writing it (#807).
- A folder name containing ` │ ` no longer leaves the project link open over the rest of the HUD when line 1 wraps.

## [0.10.0] - 2026-10-01

This release is a rewrite for simplicity, with the same options (except `display.showDiskUsage`, below) in about half the source and a quarter of the test code. It needs Claude Code v2.1.260 or later.

### Changed
- Read `version`, `cost`, `prompt_cache`, `session_name`, `output_style`, and `workspace.repo` from Claude Code's stdin instead of deriving them.
- The prompt-cache expiry and hit rate come from Claude Code's `prompt_cache`, so the expiry no longer reads `expired` while the cache is warm.
- `display.showCost` shows Claude Code's own cost; the local pricing-table estimate is removed.
- Context percentage always follows Claude Code's `used_percentage`, falling back to the last request's size in the transcript when Claude Code reports none. `display.autocompactBuffer` and `display.promptCacheTtlSeconds` no longer exist.
- Session duration is Claude Code's running time for the session.
- Git status comes from one `git status --porcelain=v2` call, down from four or five, and the branch link comes from `workspace.repo`. A repository with no commits now shows its branch.
- The compact layout gains expanded's branch link and push-threshold colours, and `display.timeFormat: "elapsed"` now works there.
- `/claude-hud:setup` installs a small launcher and writes `settings.json` with a helper script instead of hand-built shell commands. Existing setups keep working; re-run setup to switch. It asks nothing unless it would replace another status line; customize afterwards by asking Claude or with `/claude-hud:configure`. A `refreshInterval` you set yourself is kept.
- `/claude-hud:configure` asks one short set of questions and previews the diff.
- The default HUD no longer parses the transcript, runs `claude --version`, or keeps context or transcript caches on disk.

### Removed
- `display.showDiskUsage`. OS gauges are out of scope; show free disk space with `--extra-cmd` instead. Unknown config keys are ignored, so a config that still sets it keeps working without the segment (#796).

### Fixed
- The macOS memory reading no longer blocks the rest of the render.
- The daily cost ledger no longer throws on a non-string `session_id`.

### Security
- Sanitize the output style, tool names, tool targets (paths, Grep patterns, Bash commands), todo text, and the model name before display. They reached the terminal raw.
- `/claude-hud:setup` writes `settings.json` through a dotfiles symlink and keeps its permissions.

## [0.9.0] - 2026-10-01

### Added
- `gitStatus.showWorktree` option to show the linked worktree name after the branch, e.g. `git:(feat/x) ⎇ feat-x`, read from stdin `workspace.git_worktree` (#780).
- `display.usagePace` option to colour usage windows amber or red, marked `▲`, when they are on track to run out before they reset (#779).
- `display.skillsMaxVisible` option to control how many skill names the skills line shows before `+N more`; `0` means unlimited, default stays 4 (#739).
- `display.showWeeklyCost` option to show spend since the weekly quota window opened (`Week $123.45`), from the same ledger as `showDailyCost`; subscribers only (#762).
- `display.showDailyCost` option to show today's cumulative spend across sessions (`Today $12.34`), accumulated from the native stdin `cost.total_cost_usd` into a per-day ledger that resets at local midnight (#695).
- `display.showCacheHitRate` option to show the session's prompt-cache hit rate as `Cache hit X%` (#741).
- Expand a leading `~` and `${VAR}` in `display.externalUsagePath` and `display.externalUsageWritePath` (#760).
- `display.showModelScopedUsage` option to hide the per-model weekly windows (e.g. Fable) while keeping the 5h/7d windows (#728).

### Fixed
- Read `.claude.json` from inside `CLAUDE_CONFIG_DIR` when it is set, as Claude Code does, so `showAuth`, `showAuthUser`, and MCP counts work with a custom config directory (#776).
- Refresh the prompt-cache clock when a request starts rather than when its response arrives, ignoring client-side slash command records, interrupt markers, and subagent requests (#719).
- Treat Agent `tool_result` payloads with `isAsync` or `status: async_launched` as background so the agents line stays up until the task-notification (#734).
- Pass `--no-optional-locks` on `git diff --numstat` so a timed-out statusline poll cannot leave `.git/index.lock` behind (#726).
- Render the prompt-cache clock as `until <time>` so the value reads as expiry, not write time (#727).
- Price 1-hour prompt-cache writes at 2x input instead of 1.25x in the local cost estimate (#758).
- Show the running session's Claude Code version from stdin, falling back to `claude --version`, so `CC v…` no longer sticks when `claude` is a wrapper script (#753).
- Keep the context cache fresh when Claude Code reports `used_percentage: 0` while `current_usage` already holds real tokens, so a later empty frame no longer restores a stale percentage (#743).
- Show the latest response's output speed from the API time it added instead of diffing tokens against wall-clock time between renders (#772).
- Launch the Windows + Git Bash statusline through the `cmd.exe` launcher so a statusLine shell killed mid-spawn can no longer strand a suspended `node.exe`; re-run `/claude-hud:setup` to pick it up (#748).
- Ignore `<synthetic>` assistant records when tracking the transcript model (#774).
- Show Claude Code's generated `ai-title` as the session name when the session was never renamed (#754).
- Decode every C-style escape git uses in quoted porcelain paths (#765).
- Count unmerged (`UU`, `UA`) paths in git file stats (#763).
- Translate the elapsed usage-window suffix (#768).

### Security
- Exit quietly when the setup command cannot resolve the plugin directory instead of running `dist/index.js` relative to the current project; re-run `/claude-hud:setup` to pick it up (#759).
- Sanitize session names before display (#754).
- Validate and read config files through a single file descriptor so a file swapped between the checks cannot bypass them (#732).

### Dependencies
- Update the development-only `@types/node` package from 26.2.0 to 26.6.2 (#775).

### Docs
- Document the HUD scope bar in `CONTRIBUTING.md` (#738).
- Add the ten missing config options and the absolute-path caveat for `display.externalUsagePath` to `README.zh.md` (#730).

## [0.8.0] - 2026-08-18

### Added
- Load optional per-config-directory overrides from `$CLAUDE_CONFIG_DIR/claude-hud.json` while preserving shared plugin settings (#714).
- `display.effortFormat` option (`full` | `symbol` | `text`) to render the effort indicator as symbol only or level text only; `full` keeps the current output (#691).

### Security
- Bound config file size and nesting, reject symlinked or prototype-sensitive config input, and sanitize terminal-bound config labels (#714).

## [0.7.2] - 2026-08-17

### Fixed
- Anchor prompt-cache expiry to the main-session request, ignore subagent cache writes, and detect 5-minute or 1-hour cache tiers while preserving the configured fallback (#702).

### Security
- Bound transcript request identifiers before grouping prompt-cache writes (#702).

### Dependencies
- Update the development-only `@types/node` package from 26.1.2 to 26.2.0 (#711).

## [0.7.1] - 2026-08-11

### Fixed
- Remove completed agents on the next HUD refresh after one minute and keep completed history from displacing running agents (#704).

### Security
- Sanitize, validate, and bound agent labels before terminal output (#704).

## [0.7.0] - 2026-08-07

### Added
- Read bounded model-scoped usage windows from an optional external snapshot while preserving explicit empty stdin snapshots (#690).
- Configure wall-clock hour cycles and optional seconds without changing the locale-driven default (#692).
- Right-align an ordered suffix of merged expanded rows with `display.rightAlign` (#693).
- Price Claude Opus 5, Sonnet 5, and Fable 5 in local cost estimates, including Sonnet's time-limited introductory rate (#694).
- Detect the official MiniMax Anthropic-compatible endpoints and estimate MiniMax M2.7 token/cache cost without guessing MiniMax M3's request-tier pricing (#696).
- Surface bounded MCP server failures when MCP activity or config counts are enabled, clearing a failure after a later successful result (#699).
- Cache derived opt-in authentication labels against the source profile identity (#700).

### Fixed
- Prevent short-lived Windows statusline processes from orphaning their owned Git process trees, with bounded output, timeouts, and non-interactive read-only Git behavior (#703).
- Silence `/dev/tty` probe failures during setup command execution (#686).
- Treat Unicode variation selectors as zero-width in terminal-cell calculations (#687).
- Count completed and progressive assistant token records after zero-value transcript placeholders (#698).
- Preserve configured element order in right-aligned rows and cap hostile terminal/config widths (#693).

### Security
- Sanitize, bound, cache-version, and opt-in MCP error names before terminal rendering (#699).
- Validate and version derived-auth cache entries, reject symlink/oversized reads, use private permissions, and write through unique exclusive temporary files (#700).

### Dependencies
- Update the development-only `@types/node` package from 26.1.1 to 26.1.2 (#697).

## [0.6.0] - 2026-07-20

### Added
- Support `pathLevels: "full"` to show the entire absolute working directory in the project badge, instead of being capped at the last 3 segments (#678).
- Allow users to reorder visible first-line segments with `projectLineOrder` while preserving the existing default output (#680).

### Fixed
- Show each agent's resolved runtime model when the launch input omits a model alias, while preserving unknown and provider-qualified model identifiers (#679).

### Security
- Keep full working-directory paths terminal-safe across compact, expanded, and reordered layouts by stripping control and bidirectional characters before rendering (#678, #680).

## [0.5.1] - 2026-07-17

### Fixed
- Align context, usage, and opt-in memory progress bars by terminal cell width in CJK locales, including merged and narrow layouts (#673).

## [0.5.0] - 2026-07-16

### Added
- Render bounded model-scoped weekly usage windows from Claude Code statusline input in expanded and compact layouts, including remaining-value, reset-time, threshold, and custom-color modes (#669).

### Security
- Sanitize and bound model-scoped usage labels and values before terminal rendering, and keep scoped-only input from overwriting shared external usage snapshots (#669).
- Clean compiled output before every build and enforce source-to-artifact parity so removed modules cannot remain in release packages (#670).

## [0.4.2] - 2026-07-15

### Fixed
- Show a useful git ref for detached HEAD sessions by preferring exact tags and falling back to a linked short commit label (#664).
- Preserve slash-separated branch names in GitHub branch links so clicking the HUD branch opens the expected remote branch (#664).
- Allow opt-in `--extra-cmd` hooks to use the last non-empty line of sanitized plain-text output in addition to JSON labels (#664).
- Strip control and bidirectional characters from Git refs in compact rendering (#664).

## [0.4.1] - 2026-07-14

### Fixed
- Restore the default 80% weekly-usage threshold when the setting is omitted or invalid, preventing the weekly segment from appearing at 0% while preserving the existing usage and environment defaults (#662).

## [0.4.0] - 2026-07-13

### Added
- Add opt-in routed-provider cost display for Bedrock and Vertex sessions, with explicit native-versus-estimated labeling (#648).
- Add opt-in authentication method and account display with terminal-safe truncation and active API-key precedence (#652).
- Add Traditional Chinese (`zh-Hant` / `zh-TW`) across configuration, onboarding, and rendered labels (#645).
- Add opt-in transcript and automatic model-source modes for proxy users, with bounded terminal-safe model labels (#643).

### Changed
- Show ultracode sessions as `ultracode(xhigh)` from transcript attachment and `/effort` signals (#640).
- Move locale-specific time layout into named interpolation patterns so translations control word order and spacing (#647).
- Keep effort suffixes attached to model names and enforce opt-in render guards consistently (#650).

### Fixed
- Deduplicate repeated assistant usage by bounded message IDs while preserving the idless transcript fallback (#646).
- Show cache creation and cache read tokens in compact session-token summaries (#653).
- Count symlinked rule files and directories with cycle-safe, bounded traversal and cache invalidation (#644).
- Handle non-ASCII checkout paths correctly in direct-entrypoint tests (#655).

### Removed
- Drop the `ps`-based parent-process `--effort` fallback (#471); the effort label now comes solely from Claude Code's stdin, which carries the level directly.

### Dependencies
- Bump `@types/node` from 25.9.3 to 26.1.1 (#657).
- Bump TypeScript from 6.0.3 to 7.0.2 (#656).

## [0.3.0] - 2026-06-19

### Added
- Add `display.showProvider` and `display.providerName` so custom proxy users can optionally show provider labels before the model name in compact and expanded layouts (#629).

### Changed
- Extract shared model badge formatting so compact and expanded layouts keep provider labels and effort suffixes consistent (#629).

### Fixed
- Harden and document external usage snapshot read paths as absolute-only, with focused regression coverage for relative-path rejection (#637).
- Add regression coverage for private `speed-cache` directory and cache file permissions introduced by the cache hardening work (#637).

## [0.2.1] - 2026-06-18

### Fixed
- Require explicit `CLAUDE_HUD_ALLOW_EXTRA_CMD` opt-in before running `--extra-cmd`, and document the local command trust boundary (#619).
- Merge missing seven-day usage from a configured external snapshot when stdin only supplies the five-hour usage window (#617).
- Correct Opus 4.5+ local cost estimates to the current standard Anthropic rate while keeping older Opus 4.0/4.1 pricing unchanged (#625).

## [0.2.0] - 2026-06-15

### Added
- Add opt-in session compaction count display from reliable transcript `compact_boundary` entries (#609).
- Add `CLAUDE_HUD_DISABLE` as a per-session environment kill switch that exits before stdin, transcript, config, or git work (#610).

### Changed
- Sync `/claude-hud:configure` documentation with current display options, including compaction count, Skills, MCP, prompt cache, memory, cost, and reset-label controls (#613).

### Dependencies
- Bump `@types/node` from 25.9.2 to 25.9.3 (#614).

## [0.1.1] - 2026-06-09

### Added
- Add default-off Skills and MCP activity lines, with sanitized active names and Skill-tool suppression when the Skills line is enabled (#527, #595).
- Add optional advisor model display with sanitized transcript-derived and override labels (#573).
- Add `display.autoCompactWindow` support for context denominator calculations, including token-display denominator handling (#589).

### Fixed
- Render external `balance_label` values alongside stdin `rate_limits` instead of treating them as mutually exclusive (#598, #599).
- Preserve inherited terminal width in setup-generated statusline commands before probing `/dev/tty`, fixing narrow-pane wrapping/flicker in terminals without a controlling TTY (#581).
- Use a lightweight Windows Node launcher for PowerShell/cmd setup instead of a PowerShell wrapper on every statusline refresh, reducing Windows render-time overhead while preserving update discovery (#555).
- Collapse whitespace in multiline Bash tool targets before truncation so the tools line stays single-line (#594).
- Harden advisor, Skills, and MCP labels against control characters, terminal escapes, bidi controls, and oversized activity names (#573, #595).
- Validate `autoCompactWindow` as an integer before using it in context calculations (#589).

### Changed
- Clarify in release docs that `.claude-plugin/plugin.json` is the Claude Code update/cache version source (#591).

### Dependencies
- Bump `@types/node` from 25.9.1 to 25.9.2 (#593).
- Refresh the lockfile to clear the transitive `brace-expansion` audit advisory.

## [0.1.0] - 2026-06-03

### Added
- Effort-level display in the model bracket (#471).
- Native stdin `cost.total_cost_usd` support, external usage snapshot fallback, prompt-cache countdown, and optional JSON snapshots for stdin `rate_limits` (#381, #477, #478, #570).
- Vertex AI provider detection with cost estimation disabled for Vertex sessions (#479).
- Usage display controls for reset labels, absolute/relative reset times, compact display, remaining mode, elapsed/percentage mode, and third-party balance labels (#415, #421, #433, #536, #541, #572).
- Layout and configuration controls for expanded merge groups, wrapped branch display, terminal width fallbacks, `/add-dir` workspace directories, progress bar colors, tool name wrapping/truncation, and custom line placement (#474, #476, #501, #502, #505, #571, #575).
- Session start date, last response timestamp, and Skill tool target display (#497, #537).

### Changed
- Setup is more defensive around marketplace install paths, Windows runtime guidance, Git Bash/MSYS routing, existing statusline backups, and PowerShell wrapper generation (#399, #473, #532, #538, #546, #567).
- Rendering now handles narrow terminals, unknown terminal widths, CJK ambiguous-width glyphs, branch links, progress-label padding, OSC 8 hyperlinks, and tool wrapping more consistently (#427, #439, #443, #489, #509, #518, #561, #571).
- Chinese documentation was added and later synced with the English README (#435, #557).

### Fixed
- Bounded stdin reads to prevent statusline hangs (#378).
- Context and cache behavior for initial zero-percent frames, post-compact resets, live zero-percent usage, nonzero token totals with zero usage, and fallback todo rendering (#430, #460, #492, #508, #579).
- Transcript and task state handling for default subagent labels, duplicate-content `TodoWrite` task IDs, background-agent timing, stale transcript agent caches, and adjacent session usage deduplication (#455, #456, #515, #560, #579).
- Git and render correctness for renamed files, quoted arrow filenames, Unicode paths, line diffs, and OSC link truncation (#451, #543, #561).
- Platform-specific behavior for Bedrock provider labels, Linux memory parsing, Windows console flashes, unsafe progress-bar code points, and PowerShell setup output (#468, #523, #567).
- Speed and cost display edge cases, including native cost fallback, speed cache scoping, short-window accumulation, Claude Haiku 4.x pricing, enterprise aliases, and effort schema changes (#440, #453, #486, #491, #496).
- Windows + PowerShell `/claude-hud:setup` now writes a `statusline.ps1` wrapper with a guarded width fallback and corrected version-directory glob (#521).
- Added Windows PowerShell 5.1 guidance for writing `settings.json` without a UTF-8 BOM.

### Dependencies
- Bumped TypeScript and `@types/node` development dependencies across the 0.1.0 cycle (#383, #426, #465, #533, #554, #565).

## [0.0.12] - 2026-04-04

### Added
- Chinese (`zh`) HUD labels as an explicit opt-in, while keeping English as the default.
- Guided language selection in `/claude-hud:configure` so users can choose English or Chinese without hand-editing JSON.
- Offline estimated session cost display via `display.showCost` for known Anthropic model families, derived from local transcript token usage only.
- Session token totals, output-style display, git push count threshold coloring, configurable model badge formatting, and a custom model override.
- Git file diff rendering with per-file and total line deltas, plus clickable OSC 8 file links where supported.

### Changed
- Usage display now relies only on Claude Code's official stdin `rate_limits` fields. Background OAuth usage polling, related cache/lock behavior, and credential-derived subscriber plan labels were removed.
- Setup and configure flows now better support simple onboarding: Windows setup prefers Node.js guidance, the GitHub star prompt includes `gh` compatibility guidance, and configure now exposes language as a first-class guided choice.
- Plugin detection, config caching, and transcript-derived activity/session metadata are more robust and better covered by tests.

### Fixed
- Stabilize Claude Code version cache behavior across resolved binary paths and mtimes, fixing Node 20 CI failures.
- Stop guessing auth mode from environment variables alone.
- Preserve task IDs across `TodoWrite`, detect transcript agents recorded as `Agent`, and improve narrow-terminal wrapping including OSC hyperlink width handling.
- Improve macOS memory reporting, config cache invalidation, and fallback rendering when terminal width is unavailable.
- Clarify official usage-data behavior and keep Bedrock/unknown pricing cases hidden rather than showing misleading estimates.

## [0.0.10] - 2026-03-23

### Added
- Configurable HUD color overrides, including named presets, 256-color indices, and hex values.
- `display.customLine` support for a short custom phrase in the HUD.
- New opt-in display toggles for session name, combined context mode (`display.contextValue: "both"`), Claude Code version, and approximate system RAM usage in expanded layout.

### Changed
- Setup and plugin detection now better handle `CLAUDE_CONFIG_DIR`, Windows shell quoting, and Bun `--env-file` installs without inheriting project environment files.
- Usage display now prefers Claude Code stdin `rate_limits` data when available, still falls back to the existing OAuth/cache path, and presents weekly-only/free-user usage more cleanly.
- Context percentages and token displays now follow Claude Code's reported context window size, including newer 1M-context sessions, with a lower fallback autocompact estimate that better matches `/context`.
- Usage text output now keeps the last successful values visible while syncing, shows the 7-day reset countdown when applicable, and clarifies that standard proxy environment variables are the supported way to route Anthropic traffic.
- Progress bars and expanded-layout output now adapt more cleanly to narrow terminal widths.

### Fixed
- Setup is more reliable in sessions that previously failed to surface the HUD until Claude Code restarted, and plugin command discovery no longer fails with unknown-skill errors after install.
- Usage handling is more resilient under OAuth token refreshes, proxy tunnels, explicit TLS overrides, zero-byte lock files, stale-cache recovery, and rate-limit edge cases that previously caused repeated `429` or syncing failures.
- Account-scoped credential lookup and plugin selection are more reliable for multi-account setups and multiple installed plugin versions.
- Expanded-layout rendering now preserves speed, duration, extra labels, and weekly-only usage output correctly.
- Tool execution no longer scrolls the terminal to the top, and transcript reparsing now avoids repeatedly caching partial parse results on large histories.

---

## [0.0.9] - 2026-03-05

### Changed
- Add Usage API timeout override via `CLAUDE_HUD_USAGE_TIMEOUT_MS` (default now 15s).

### Fixed
- Setup instructions now generate shell-safe Windows commands for `win32 + bash` environments (#121, #148).
- Bedrock startup model labels now normalize known model IDs when `model.display_name` is missing (#137).
- Usage API reliability improvements for proxy and OAuth token-refresh edge cases:
  - Respect `HTTPS_PROXY`/`ALL_PROXY`/`HTTP_PROXY` with `NO_PROXY` bypass.
  - Preserve usage and plan display when keychain tokens refresh without `subscriptionType` metadata.
  - Reduce false `timeout`/`403` usage warnings in proxied and high-latency environments (#146, #161, #162).
- Render output now preserves regular spaces instead of non-breaking spaces to avoid vertical statusline rendering issues on startup (#142).

---

## [0.0.8] - 2026-03-03

### Added
- Session name display in the statusline (#155).
- `display.contextValue: "remaining"` mode to show remaining context percent (#157).
- Regression tests for `CLAUDE_CONFIG_DIR` path handling, keychain service resolution fallback ordering, and config counter overlap edge cases.

### Changed
- Prefer subscription plan labels over API env-var detection for account type display (#158).
- Usage reset time formatting now switches to days when the reset window is 24h or more (#132).

### Fixed
- Respect `CLAUDE_CONFIG_DIR` for HUD config lookup, usage cache, speed cache, and legacy credentials file paths (#126).
- Improve macOS Keychain credential lookup for multi-profile setups by using profile-specific service names with compatibility fallbacks.
- Fix config counting overlap detection so project `.claude` files are still counted when `cwd` is home and user scope is redirected.
- Prevent HUD rows from disappearing in narrow terminals (#159).
- Handle object-based legacy layout values safely during config migration (#144).
- Prevent double-counting user vs project `CLAUDE.md` when `cwd` is home (#141).

### Dependencies
- Bump `@types/node` from `25.2.3` to `25.3.3` (#153).
- Bump `c8` from `10.1.3` to `11.0.0` (#154).

---

## [0.0.7] - 2026-02-06

### Changed
- **Redesigned default layout** — clean 2-line display replaces the previous multi-line default
  - Line 1: `[Opus | Max] │ my-project git:(main*)`
  - Line 2: `Context █████░░░░░ 45% │ Usage ██░░░░░░░░ 25% (1h 30m / 5h)`
- Model bracket moved to project line (line 1)
- Context and usage bars combined onto a single line with `│` separator
- Shortened labels: "Context Window" → "Context", "Usage Limits" → "Usage"
- Consistent `dim()` styling on both labels
- All optional features hidden by default: tools, agents, todos, duration, config counts
- Bedrock provider detection (#111)
- Output speed display (#110)
- Token context display option (#108)
- Seven-day usage threshold config (#107)

### Added
- Setup onboarding now offers optional features (tools, agents & todos, session info) before finishing
- `display.showSpeed` config option for output token speed

### Fixed
- Show API failure reason in usage display (#109)
- Support task todo updates in transcript parsing (#106)
- Keep HUD to one line in compact mode (#105)
- Use Platform context instead of uname for setup detection (#95)

---

## [0.0.6] - 2026-01-14

### Added
- **Expanded multi-line layout mode** - splits the overloaded session line into semantic lines (#76)
  - Identity line: model, plan, context bar, duration
  - Project line: path, git status
  - Environment line: config counts (CLAUDE.md, rules, MCPs, hooks)
  - Usage line: rate limits with reset times
- New config options:
  - `lineLayout`: `'compact'` | `'expanded'` (default: `'expanded'` for new users)
  - `showSeparators`: boolean (orthogonal to layout)
  - `display.usageThreshold`: show usage line only when >= N%
  - `display.environmentThreshold`: show env line only when counts >= N

### Changed
- Default layout is now `expanded` for new installations
- Threshold logic uses `max(5h, 7d)` to ensure high 7-day usage isn't hidden

### Fixed
- Ghost installation detection and cleanup in setup command (#75)

### Migration
- Existing configs with `layout: "default"` automatically migrate to `lineLayout: "compact"`
- Existing configs with `layout: "separators"` migrate to `lineLayout: "compact"` + `showSeparators: true`

---

## [0.0.5] - 2026-01-14

### Added
- Native context percentage support for Claude Code v2.1.6+
  - Uses `used_percentage` field from stdin when available (accurate, matches `/context`)
  - Automatic fallback to manual calculation for older versions
  - Handles edge cases: NaN, negative values, values >100
- `display.autocompactBuffer` config option (`'enabled'` | `'disabled'`, default: `'enabled'`)
  - `'enabled'`: Shows buffered % (matches `/context` when autocompact ON) - **default**
  - `'disabled'`: Shows raw % (matches `/context` when autocompact OFF)
- EXDEV cross-device error detection for Linux plugin installation (#53)

### Changed
- Context percentage now uses percentage-based buffer (22.5%) instead of hardcoded 45k tokens (#55)
  - Scales correctly for enterprise context windows (>200k)
- Remove automatic PR review workflow (#67)

### Fixed
- Git status: move `--no-optional-locks` to correct position as global git option (#65)
- Prevent stale `index.lock` files during git operations (#63)
- Exclude disabled MCP servers from count (#47)
- Reconvert Date objects when reading from usage API cache (#45)

### Credits
- Ideas from [#30](https://github.com/jarrodwatts/claude-hud/pull/30) ([@r-firpo](https://github.com/r-firpo)), [#43](https://github.com/jarrodwatts/claude-hud/pull/43) ([@yansircc](https://github.com/yansircc)), [#49](https://github.com/jarrodwatts/claude-hud/pull/49) ([@StephenJoshii](https://github.com/StephenJoshii)) informed the autocompact solution

### Dependencies
- Bump @types/node from 25.0.3 to 25.0.6 (#61)

---

## [0.0.4] - 2026-01-07

### Added
- Configuration system via `~/.claude/plugins/claude-hud/config.json`
- Interactive `/claude-hud:configure` skill for in-Claude configuration
- Usage API integration showing 5h/7d rate limits (Pro/Max/Team)
- Git status with dirty indicator and ahead/behind counts
- Configurable path levels (1-3 directory segments)
- Layout options: default and separators
- Display toggles for all HUD elements

### Fixed
- Git status spacing: `main*↑2↓1` → `main* ↑2 ↓1`
- Root path rendering: show `/` instead of empty
- Windows path normalization

### Credits
- Config system, layouts, path levels, git toggle by @Tsopic (#32)
- Usage API, configure skill, bug fixes by @melon-hub (#34)

---

## [0.0.3] - 2025-01-06

### Added
- Display git branch name in session line (#23)
- Display project folder name in session line (#18)
- Dynamic platform and runtime detection in setup command (#24)

### Changed
- Remove redundant COMPACT warning at high context usage (#27)

### Fixed
- Skip auto-review for fork PRs to prevent CI failures (#25)

### Dependencies
- Bump @types/node from 20.19.27 to 25.0.3 (#2)

---

## [0.0.2] - 2025-01-04

### Security
- Add CI workflow to build dist/ after merge - closes attack vector where malicious code could be injected via compiled output in PRs
- Remove dist/ from git tracking - PRs now contain source only, CI handles compilation

### Fixed
- Add 45k token autocompact buffer to context percentage calculation - now matches `/context` output accurately by accounting for Claude Code's reserved autocompact space
- Fix CI caching with package-lock.json
- Use Opus 4.5 for GitHub Actions code review

### Changed
- Setup command now auto-detects installed plugin version (no manual path updates needed)
- Setup prompts for optional GitHub star after successful configuration
- Remove husky pre-commit hook (CI now handles dist/ compilation)

### Dependencies
- Bump c8 from 9.1.0 to 10.1.3

---

## [0.0.1] - 2025-01-04

Initial release of Claude HUD as a Claude Code statusline plugin.

### Features
- Real-time context usage monitoring with color-coded progress bar
- Active tool tracking with completion counts
- Running agent status with elapsed time
- Todo progress display
- Native token data from Claude Code stdin
- Transcript parsing for tool/agent/todo activity
