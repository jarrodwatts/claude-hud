// Behaviour the golden harness can't pin cheaply: visibility rules, fallbacks,
// clock-relative activity, and sanitization. Every case renders through renderLines.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderLines } from '../src/render/index.ts';
import { mergeConfig } from '../src/config.ts';
import { setLanguage } from '../src/i18n/index.ts';
import { textWidth } from '../src/render/ansi.ts';

const NOW = new Date(2026, 9, 1, 12, 0).getTime();
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BRIGHT_MAGENTA = '\x1b[95m';
const BRIGHT_BLUE = '\x1b[94m';

const plain = (s) => s.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');
const ago = (ms) => new Date(NOW - ms);
const from = (ms) => new Date(NOW + ms);

function ctx({ config = {}, stdin = {}, transcript = {}, ...rest } = {}) {
  return {
    stdin: {
      model: { display_name: 'Opus' },
      cwd: '/home/u/dev/my-project',
      context_window: { context_window_size: 200000, used_percentage: 45, current_usage: { input_tokens: 90000 } },
      ...stdin,
    },
    transcript: { tools: [], agents: [], todos: [], ...transcript },
    claudeMdCount: 0,
    rulesCount: 0,
    mcpCount: 0,
    hooksCount: 0,
    costTotals: null,
    outputSpeed: null,
    gitStatus: null,
    usageData: null,
    memoryUsage: null,
    extraLabel: null,
    ...rest,
    config: mergeConfig(config),
  };
}

const raw = (c, columns = null) => renderLines(c, columns, NOW);
const lines = (c, columns = null) => raw(c, columns).map(plain);
const usage = (overrides = {}) => ({
  fiveHour: 25,
  sevenDay: 40,
  fiveHourResetAt: from(90 * MINUTE),
  sevenDayResetAt: from(50 * HOUR),
  ...overrides,
});
const fable = (percent = 60) => ({ label: 'Fable', percent, resetAt: from(30 * HOUR) });
const compact = (config = {}) => ({ ...config, lineLayout: 'compact' });

afterEach(() => setLanguage('en'));

test('every line starts with a reset so earlier colour cannot leak in', () => {
  for (const line of raw(ctx({ usageData: usage() }))) assert.ok(line.startsWith('\x1b[0m'), JSON.stringify(line));
});

test('scoped usage windows follow 5h and weekly, with the window length in compact', () => {
  const data = usage({ sevenDay: 85, scopedWindows: [fable()] });
  assert.equal(
    lines(ctx({ usageData: data }))[1],
    'Context █████░░░░░ 45% │ Usage 5h ███░░░░░░░ 25% (resets in 1h 30m) | Weekly █████████░ 85% (resets in 2d 2h) | Fable ██████░░░░ 60% (resets in 1d 6h)',
  );
  assert.equal(
    lines(ctx({ usageData: data, config: compact() }))[0],
    '[Opus] █████░░░░░ 45% | my-project | Usage ███░░░░░░░ 25% (1h 30m / 5h) | Weekly █████████░ 85% (2d 2h / Weekly) | Fable ██████░░░░ 60% (1d 6h / 7d)',
  );
});

test('scoped-only usage leads with the Usage label; hiding scoped windows keeps the balance', () => {
  const scopedOnly = usage({ fiveHour: null, sevenDay: null, scopedWindows: [fable()] });
  assert.equal(lines(ctx({ usageData: scopedOnly }))[1], 'Context █████░░░░░ 45% │ Usage Fable ██████░░░░ 60% (resets in 1d 6h)');

  const hidden = { config: { display: { showModelScopedUsage: false } } };
  assert.equal(lines(ctx({ usageData: scopedOnly, ...hidden }))[1], 'Context █████░░░░░ 45%');
  assert.equal(
    lines(ctx({ usageData: { ...scopedOnly, balanceLabel: '¥6.35' }, ...hidden }))[1],
    'Context █████░░░░░ 45% │ Usage ¥6.35',
  );
  const high = usage({ fiveHour: 10, sevenDay: 10, scopedWindows: [fable(95)] });
  const threshold = { display: { showModelScopedUsage: false, usageThreshold: 50 } };
  assert.equal(lines(ctx({ usageData: high, config: threshold }))[1], 'Context █████░░░░░ 45%', 'a hidden window cannot lift usage over the threshold');
});

test('a reached limit replaces the windows; compact drops the Usage label', () => {
  const data = usage({ fiveHour: 100, balanceLabel: '¥6.35', scopedWindows: [fable()] });
  assert.equal(
    lines(ctx({ usageData: data }))[1],
    'Context █████░░░░░ 45% │ Usage ⚠ Limit reached (resets in 1h 30m) | Fable ██████░░░░ 60% (resets in 1d 6h) | ¥6.35',
  );
  assert.match(lines(ctx({ usageData: data, config: compact() }))[0], /my-project \| ⚠ Limit reached \(resets in 1h 30m\) \| Fable .* \| ¥6\.35$/);
  assert.match(lines(ctx({ usageData: usage({ sevenDay: 100, sevenDayResetAt: null }) }))[1], /Usage ⚠ Limit reached$/);
  assert.match(lines(ctx({ usageData: data, config: { display: { usageCompact: true } } }))[1], /│ ⚠ Limit \(1h 30m\) \| Fable: 60% \(1d 6h\) \| ¥6\.35$/);
});

test('below usageThreshold only a balance remains', () => {
  const config = { display: { usageThreshold: 50 } };
  assert.equal(lines(ctx({ usageData: usage(), config }))[1], 'Context █████░░░░░ 45%');
  assert.equal(lines(ctx({ usageData: usage({ balanceLabel: '¥6.35' }), config }))[1], 'Context █████░░░░░ 45% │ Usage ¥6.35');
  assert.equal(lines(ctx({ usageData: usage({ balanceLabel: '¥6.35' }), config: compact(config) }))[0], '[Opus] █████░░░░░ 45% | my-project | ¥6.35');
  assert.equal(lines(ctx({ usageData: usage(), config: { display: { showUsage: false } } }))[1], 'Context █████░░░░░ 45%');
});

const usageColour = (percent, display = {}, extra = {}) => {
  const data = usage({ fiveHour: percent, sevenDay: null });
  return raw(ctx({ usageData: data, config: { display }, ...extra })).join('\n');
};

test('usage bands default to amber at 75 and red at 90', () => {
  assert.ok(usageColour(74).includes(`${BRIGHT_BLUE}74%`));
  assert.ok(usageColour(75).includes(`${BRIGHT_MAGENTA}75%`));
  assert.ok(usageColour(89).includes(`${BRIGHT_MAGENTA}89%`));
  assert.ok(usageColour(90).includes(`${RED}90%`));
});

test('usageWarningThreshold and usageCriticalThreshold move the usage bands', () => {
  const display = { usageWarningThreshold: 70, usageCriticalThreshold: 85 };
  assert.ok(usageColour(69, display).includes(`${BRIGHT_BLUE}69%`));
  assert.ok(usageColour(70, display).includes(`${BRIGHT_MAGENTA}70%`));
  assert.ok(usageColour(84, display).includes(`${BRIGHT_MAGENTA}84%`));
  assert.ok(usageColour(85, display).includes(`${RED}85%`));
  assert.ok(usageColour(80, display).includes(`${BRIGHT_MAGENTA}\u2588`), 'the bar follows the same bands');
  assert.ok(usageColour(85, { ...display, usageCompact: true }).includes(`${RED}85%`));
});

test('a usage warning threshold at or above the critical one leaves no warning band', () => {
  const display = { usageWarningThreshold: 90, usageCriticalThreshold: 80 };
  assert.ok(usageColour(79, display).includes(`${BRIGHT_BLUE}79%`));
  assert.ok(usageColour(80, display).includes(`${RED}80%`));
  assert.ok(usageColour(95, display).includes(`${RED}95%`));
});

test('usage pace still raises the colour over custom usage thresholds', () => {
  const data = usage({ fiveHour: 70, fiveHourResetAt: from(2.5 * HOUR), sevenDay: null });
  const config = { display: { usagePace: true, usageWarningThreshold: 95, usageCriticalThreshold: 99 } };
  assert.ok(raw(ctx({ usageData: data, config })).join('\n').includes(`${RED}70%`), 'projected over 100% stays red');
});

test('the memory line keeps its fixed bands under custom usage thresholds', () => {
  const memory = { usedBytes: 8e9, totalBytes: 10e9, usedPercent: 80 };
  const base = { lineLayout: 'expanded', display: { showMemoryUsage: true, showUsage: false } };
  assert.ok(raw(ctx({ memoryUsage: memory, config: base })).join('\n').includes(`${BRIGHT_MAGENTA}80%`));
  const custom = { ...base, display: { ...base.display, usageWarningThreshold: 85, usageCriticalThreshold: 95 } };
  assert.ok(raw(ctx({ memoryUsage: memory, config: custom })).join('\n').includes(`${BRIGHT_MAGENTA}80%`));
});

test('weekly-only usage keeps its label in both layouts', () => {
  const data = usage({ fiveHour: null });
  assert.equal(lines(ctx({ usageData: data }))[1], 'Context █████░░░░░ 45% │ Usage Weekly ████░░░░░░ 40% (resets in 2d 2h)');
  assert.match(lines(ctx({ usageData: data, config: compact() }))[0], /my-project \| Weekly ████░░░░░░ 40%/);
});

test('usage pace colours the percent, marks it, and overrides the thresholds', () => {
  const data = usage({ fiveHour: 70, fiveHourResetAt: from(2.5 * HOUR), sevenDay: 50, sevenDayResetAt: from(84 * HOUR) });
  const config = { display: { usagePace: true, usageThreshold: 80 } };
  for (const layout of [{}, compact()]) {
    const line = raw(ctx({ usageData: data, config: { ...config, ...layout } })).join('\n');
    assert.ok(line.includes(`${RED}70%`), 'projected over 100% is red');
    assert.ok(line.includes(`${RED}▲`));
    assert.match(plain(line), /70% ▲.*Weekly.*50% ▲/, 'amber weekly pace surfaces the weekly window');
    assert.ok(line.includes(`${BRIGHT_MAGENTA}50%`));
  }
  assert.equal(lines(ctx({ usageData: data, config: { display: { usageThreshold: 80 } } }))[1], 'Context █████░░░░░ 45%');
});

const memory = { totalBytes: 16 * 2 ** 30, usedBytes: 8 * 2 ** 30, freeBytes: 8 * 2 ** 30, usedPercent: 50 };
const withMemory = { display: { showMemoryUsage: true }, elementOrder: ['project', 'context', 'usage', 'memory'] };

test('a visible memory bar widens the other bar labels to match', () => {
  const data = usage({ sevenDay: 85 });
  assert.deepEqual(lines(ctx({ usageData: data, memoryUsage: memory, config: withMemory })).slice(1), [
    'Context    █████░░░░░ 45% │ Usage      ███░░░░░░░ 25% (resets in 1h 30m) | Weekly     █████████░ 85% (resets in 2d 2h)',
    'Approx RAM █████░░░░░ 8.0 GB / 16 GB (50%)',
  ]);
  assert.equal(lines(ctx({ usageData: data, config: withMemory }))[1].slice(0, 9), 'Context █');
  assert.equal(lines(ctx({ usageData: data, memoryUsage: memory, config: compact(withMemory) })).length, 1, 'memory is expanded-only');
});

test('a merged row that does not fit stacks with aligned labels', () => {
  assert.deepEqual(lines(ctx({ usageData: usage({ sevenDay: 85 }), memoryUsage: memory, config: withMemory }), 60).slice(1), [
    'Context    ███░░░ 45%',
    'Usage      ██░░░░ 25% (resets in 1h 30m)',
    'Weekly     █████░ 85% (resets in 2d 2h)',
    'Approx RAM ███░░░ 8.0 GB / 16 GB (50%)',
  ]);
  assert.deepEqual(lines(ctx({ usageData: usage() }), 50).slice(1), ['Context ██░░ 45%', 'Usage   █░░░ 25% (resets in 1h 30m)']);
  setLanguage('zh-Hans');
  const stacked = lines(ctx({ usageData: usage({ sevenDay: 85 }), memoryUsage: memory, config: withMemory }), 60).slice(1);
  const barColumns = stacked.map((line) => textWidth(line.slice(0, line.search(/[█░]/))));
  assert.equal(new Set(barColumns).size, 1, `CJK labels pad by cell width: ${stacked.join(' / ')}`);
});

test('rightAlign pushes the rest of a merged row flush right', () => {
  const config = { display: { rightAlign: ['usage'] } };
  const [, row] = lines(ctx({ usageData: usage(), config }), 100);
  assert.equal(row.length, 100);
  assert.match(row, /^Context █████░░░░░ 45% {2,}Usage ███░░░░░░░ 25% \(resets in 1h 30m\)$/);
  const unaligned = 'Context █████░░░░░ 45% │ Usage ███░░░░░░░ 25% (resets in 1h 30m)';
  assert.equal(lines(ctx({ usageData: usage(), config }))[1], unaligned, 'no width, no alignment');
  assert.equal(lines(ctx({ usageData: usage(), config: { display: { rightAlign: ['context'] } } }), 100)[1], unaligned, 'nothing precedes it');
});

test('project paths keep the configured trailing segments on POSIX and Windows', () => {
  const project = (cwd, pathLevels) => lines(ctx({ stdin: { cwd }, config: { pathLevels } }))[0].replace('[Opus] │ ', '');
  assert.equal(project('/home/u/dev/app', 2), 'dev/app');
  assert.equal(project('/home/u/dev/app/', 'full'), '/home/u/dev/app');
  assert.equal(project('/', 1), '/');
  assert.equal(project('C:\\Users\\me\\app', 1), 'app');
  assert.equal(project('C:\\Users\\me\\app', 'full'), 'C:/Users/me/app');
  assert.equal(project('C:\\', 'full'), 'C:/');
  assert.equal(project('\\\\server\\share\\app', 'full'), '//server/share/app');
});

test('showLaunchDir prefixes the launch directory once the shown path no longer includes it', () => {
  const project = (cwd, project_dir, pathLevels = 1, showLaunchDir = true) => (
    lines(ctx({ stdin: { cwd, workspace: { project_dir } }, config: { pathLevels, display: { showLaunchDir } } }))[0].replace('[Opus] │ ', '')
  );
  assert.equal(project('/w/repo', '/w/repo'), 'repo');
  assert.equal(project('/w/repo/src', '/w/repo'), 'repo › src');
  assert.equal(project('/w/repo/src', '/w/repo', 2), 'repo/src');
  assert.equal(project('/w/repo/src/lib', '/w/repo', 2), 'repo › src/lib');
  assert.equal(project('/w/repo/src', '/w/repo', 'full'), '/w/repo/src');
  assert.equal(project('/w/repox/src', '/w/repo', 2), 'repo › repox/src', 'compares whole segments');
  assert.equal(project('/tmp', '/w/repo'), 'repo › tmp');
  assert.equal(project('C:\\w\\repo\\src', 'C:\\w\\repo'), 'repo › src');
  assert.equal(project('/w/repo/src', '/w/re\x1b[31mpo'), 'repo › src', 'sanitized');
  assert.equal(project('/w/repo/src', ''), 'src');
  assert.equal(project('/w/repo/src', '/'), 'src');
  assert.equal(project('/w/repo/src', '/w/repo', 1, false), 'src');
});

test('the model badge keeps effort on the model and places the provider by showProvider', () => {
  const badge = (stdin, display = {}, transcript = {}) => lines(ctx({ stdin: { model: { display_name: 'Opus', id: 'opusplan' }, ...stdin }, transcript, config: { display } }))[0].split(' │ ')[0];
  const xhigh = { effort: { level: 'xhigh' } };
  assert.equal(badge({}), '[Opus | Enterprise]');
  assert.equal(badge(xhigh, { showEffortLevel: true }), '[Opus ◕ xhigh | Enterprise]');
  assert.equal(badge(xhigh, { showEffortLevel: true, showProvider: true, providerName: 'Acme' }), '[Acme | Opus ◕ xhigh]');
  assert.equal(badge(xhigh, { showEffortLevel: true, effortFormat: 'symbol' }), '[Opus ◕ | Enterprise]');
  assert.equal(badge(xhigh, { showEffortLevel: true, effortFormat: 'symbol' }, { ultracodeActive: true }), '[Opus ◕ ultracode(xhigh) | Enterprise]');
});

test('the advisor shows a readable model name or the override, capped', () => {
  const advisor = (advisorModel, display = {}) => lines(ctx({ transcript: { advisorModel }, config: { display: { showAdvisor: true, ...display } } }))[0].split(' │ ').at(-1);
  assert.equal(advisor('claude-opus-4-7'), 'Advisor: Opus 4.7');
  assert.equal(advisor('sonnet'), 'Advisor: Sonnet');
  assert.equal(advisor('claude-custom-x'), 'Advisor: custom-x');
  assert.equal(advisor('claude-opus-4-7', { advisorOverride: 'Reviewer' }), 'Advisor: Reviewer');
  assert.equal(advisor('x'.repeat(80)), `Advisor: ${'x'.repeat(64)}`);
  assert.equal(advisor('claude-opus-4-7', { advisorOverride: 'A'.repeat(63) + '😀' + 'B' }), `Advisor: ${'A'.repeat(63)}`);
  assert.equal(advisor(undefined), 'my-project');
});

test('projectLineOrder moves keyed parts and keeps unlisted ones after them', () => {
  const config = { projectLineOrder: ['duration', 'project'], display: { showDuration: true, showSessionName: true, customLine: 'hi', customLinePosition: 'first' } };
  const stdin = { session_name: 'auth-fix', cost: { total_duration_ms: 5 * MINUTE } };
  assert.equal(lines(ctx({ stdin, config }))[0], 'hi │ ⏱ 5m │ my-project │ [Opus] │ auth-fix');
});

test('projectLineOrder keeps listed parts together around unkeyed ones (#877)', () => {
  const config = compact({ projectLineOrder: ['model', 'duration', 'project'], display: { showDuration: true, showConfigCounts: true } });
  const stdin = { cost: { total_duration_ms: 5 * MINUTE } };
  const line = lines(ctx({ stdin, config, claudeMdCount: 1 }))[0];
  assert.ok(line.includes('⏱ 5m | my-project'), line);
});

test('projectLineOrder can move the compactions count in the compact layout (#885)', () => {
  const config = compact({ projectLineOrder: ['model', 'compactions'], display: { showCompactions: true, showDuration: true } });
  const stdin = { cost: { total_duration_ms: 5 * MINUTE } };
  const line = lines(ctx({ stdin, config, transcript: { compactionCount: 2 } }))[0];
  assert.equal(line, '[Opus] █████░░░░░ 45% | Compactions: 2 | my-project | ⏱ 5m');
});

const gitStatus = { branch: 'main', isDirty: true, ahead: 3, behind: 1, lineDiff: { added: 12, deleted: 4 }, fileStats: { modified: 2, added: 1, deleted: 1, untracked: 3, trackedFiles: [] } };
const gitConfig = { gitStatus: { showAheadBehind: true, showFileStats: true, showWorktree: true, pushWarningThreshold: 2, pushCriticalThreshold: 3 } };

test('git shows line diffs in expanded and file counts in compact', () => {
  const stdin = { workspace: { git_worktree: 'feature-x' } };
  assert.equal(lines(ctx({ gitStatus, stdin, config: gitConfig }))[0], '[Opus] │ my-project git:(main* ↑3 ↓1 [+12 -4]) ⎇ feature-x');
  assert.equal(lines(ctx({ gitStatus, stdin, config: compact(gitConfig) }))[0], '[Opus] █████░░░░░ 45% | my-project git:(main* ↑3 ↓1 !2 +1 ✘1 ?3) ⎇ feature-x');
  assert.ok(raw(ctx({ gitStatus, config: gitConfig }))[0].includes(`${RED}↑3`), 'at the critical threshold');
  assert.equal(lines(ctx({ gitStatus, config: { gitStatus: { enabled: false } } }))[0], '[Opus] │ my-project');
});

test('protectedBranches wraps a listed branch in 🚨, in the critical color (#902)', () => {
  const config = { gitStatus: { protectedBranches: ['main', 'master'] } };
  assert.equal(lines(ctx({ gitStatus, config }))[0], '[Opus] │ my-project git:(🚨main*🚨)');
  assert.ok(raw(ctx({ gitStatus, config }))[0].includes(`${RED}🚨main*🚨`));
  assert.equal(lines(ctx({ gitStatus: { ...gitStatus, branch: 'feat/x' }, config }))[0], '[Opus] │ my-project git:(feat/x*)');
  assert.equal(lines(ctx({ gitStatus }))[0], '[Opus] │ my-project git:(main*)');
});

test('git branchOverflow wrap puts git in its own part', () => {
  const config = { gitStatus: { branchOverflow: 'wrap' } };
  assert.equal(lines(ctx({ gitStatus, config }))[0], '[Opus] │ my-project │ git:(main*)');
  assert.deepEqual(lines(ctx({ gitStatus, config }), 15).slice(0, 3), ['[Opus]', 'my-project', 'git:(main*)']);
});

test('jj has its own toggle, a conflict marker, and no git-only details', () => {
  const jj = { ...gitStatus, vcs: 'jj', conflict: true, branchUrl: 'https://github.com/a/b/tree/main' };
  const config = { ...gitConfig, jjStatus: { enabled: true } };
  const stdin = { workspace: { git_worktree: 'feature-x' } };
  assert.equal(lines(ctx({ gitStatus: jj, stdin, config }))[0], '[Opus] │ my-project jj:(main* !conflict)');
  assert.ok(!raw(ctx({ gitStatus: jj, config }))[0].includes('github.com'), 'no branch link');
  assert.equal(lines(ctx({ gitStatus: jj, config: gitConfig }))[0], '[Opus] │ my-project');
  assert.equal(lines(ctx({ gitStatus: jj, config: { jjStatus: { enabled: true, showConflicts: false, showDirty: false } } }))[0], '[Opus] │ my-project jj:(main)');
});

test("the git files line keeps git's order and hides below 60 columns", () => {
  const cwd = path.join(tmpdir(), 'hud-files');
  const names = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts'];
  const trackedFiles = [
    ...names.map((name) => ({ basename: name, fullPath: name, type: 'modified', lineDiff: { added: 1, deleted: 0 } })),
    { basename: 'outside.ts', fullPath: '../outside.ts', type: 'added' },
  ];
  const status = { ...gitStatus, fileStats: { ...gitStatus.fileStats, trackedFiles } };
  const c = ctx({ gitStatus: status, stdin: { cwd }, config: gitConfig });
  const files = raw(c, 120).at(-1);
  assert.equal(plain(files), '~a.ts(+1)  ~b.ts(+1)  ~c.ts(+1)  ~d.ts(+1)  ~e.ts(+1)  ~f.ts(+1)  +2 more  ?3');
  assert.ok(files.includes(`file://${cwd}/a.ts`));
  assert.ok(!lines(c, 59).some((line) => line.includes('a.ts')));
});

test('a running Bash target is cut from the start, not shortened like a path (#890)', () => {
  const bash = (target) => ({ id: target, name: 'Bash', status: 'running', target, startTime: ago(MINUTE) });
  const config = { display: { showTools: true } };
  const shown = (target) => lines(ctx({ transcript: { tools: [bash(target)] }, config }))[2];
  assert.equal(shown('git -C /home/me/project status'), '◐ Bash: git -C /home/me/p...');
  assert.equal(shown('curl -s https://example.com/ap...'), '◐ Bash: curl -s https://e...');
  assert.equal(shown('npm test -- --watch'), '◐ Bash: npm test -- --watch');
  assert.equal(shown('echo \x1b[31mred\x1b[0m'), '◐ Bash: echo red');
});

test('showSeparators puts a rule before the first activity line, clamped to the width', () => {
  const tool = { id: '1', name: 'Read', status: 'completed', startTime: ago(MINUTE) };
  const config = { showSeparators: true, display: { showTools: true } };
  assert.deepEqual(lines(ctx({ transcript: { tools: [tool] }, config })).slice(2), ['─'.repeat(22), '✓ Read ×1']);
  assert.equal(lines(ctx({ transcript: { tools: [tool] }, config }), 15).find((line) => line.startsWith('─')), '─'.repeat(15));
  assert.equal(lines(ctx({ config })).length, 2, 'no activity, no rule');
});

test('tools show the two newest running, then counts by frequency', () => {
  const tool = (name, status, target) => ({ id: `${name}${Math.random()}`, name, status, target, startTime: ago(MINUTE) });
  const tools = [
    tool('Read', 'completed'), tool('Read', 'completed'), tool('Edit', 'error'), tool('Glob', 'completed'), tool('Bash', 'completed'),
    tool('Grep', 'completed'), tool('Write', 'running', 'C:\\work\\src\\very\\long\\path\\auth.ts'), tool('mcp__github__create_issue', 'running'),
  ];
  const display = { showTools: true, toolNameMaxLength: 10 };
  assert.equal(lines(ctx({ transcript: { tools }, config: { display } }))[2], '◐ Write: .../auth.ts | ◐ create_is… | ✓ Read ×2 | ✓ Edit ×1 | ✓ Glob ×1 | ✓ Bash ×1 | +1 more');
  const skill = tool('Skill', 'completed');
  assert.deepEqual(lines(ctx({ transcript: { tools: [skill, tools[0]], skills: ['commit'] }, config: { display: { showTools: true, showSkills: true } } })).slice(2), [
    '✓ Read ×1',
    '✓ Skills (1): commit',
  ]);
});

test('agents show running first, then those finished within a minute, three at most', () => {
  const agent = (id, status, startedAgo, endedAgo, extra = {}) => ({ id, type: id, status, startTime: ago(startedAgo), endTime: endedAgo === undefined ? undefined : ago(endedAgo), ...extra });
  const agents = [
    agent('explore', 'running', 2 * MINUTE, undefined, { model: 'claude-haiku-4-5-20251001', description: 'Finding auth code' }),
    agent('stale', 'completed', 10 * MINUTE, 61 * SECOND),
    agent('plan', 'completed', 5 * MINUTE, 30 * SECOND),
    agent('review', 'completed', 2 * HOUR + 3 * MINUTE, 10 * SECOND),
  ];
  const config = { display: { showAgents: true } };
  assert.deepEqual(lines(ctx({ transcript: { agents }, config })).slice(2), [
    '◐ explore [haiku-4.5]: Finding auth code (2m 0s)',
    '✓ plan (4m 30s)',
    '✓ review (2h 2m)',
  ]);
  const running = ['a', 'b', 'c', 'd'].map((id) => agent(id, 'running', 500));
  assert.deepEqual(lines(ctx({ transcript: { agents: [...running, agents[2]] }, config })).slice(2), ['◐ b (<1s)', '◐ c (<1s)', '◐ d (<1s)']);
  const untrusted = [agent('no-end', 'completed', MINUTE), { ...agent('nan', 'completed', MINUTE), endTime: new Date(NaN) }, agent('future', 'completed', MINUTE, -5 * SECOND)];
  assert.equal(lines(ctx({ transcript: { agents: untrusted }, config })).length, 2, 'no trustworthy completion time');
});

test('agent model IDs shorten to family and version; others pass through', () => {
  const model = (id) => lines(ctx({ transcript: { agents: [{ id: 'a', type: 't', model: id, status: 'running', startTime: ago(SECOND) }] }, config: { display: { showAgents: true } } }))[2];
  assert.equal(model('claude-opus-4-8[1m]'), '◐ t [opus-4.8] (1s)');
  assert.equal(model('claude-sonnet-5'), '◐ t [sonnet-5] (1s)');
  assert.equal(model('claude-3-7-sonnet-20250219'), '◐ t [sonnet-3.7] (1s)');
  assert.equal(model('us.anthropic.claude-opus-4-6-v1:0'), '◐ t [us.anthropic.claude-opus-4-6-v1:0] (1s)');
  assert.equal(model('claude-fable-5'), '◐ t [claude-fable-5] (1s)');
  assert.equal(model('claude-'), '◐ t (1s)');
});

test('agent effort shows next to the model only with showAgentEffort, in effortFormat', () => {
  const agent = (fields) => ({ id: 'a', type: 'review', status: 'running', startTime: ago(SECOND), effort: 'medium', ...fields });
  const line = (fields, display) => lines(ctx({ transcript: { agents: [agent(fields)] }, config: { display: { showAgents: true, ...display } } }))[2];
  assert.equal(line({ model: 'claude-haiku-4-5' }, {}), '◐ review [haiku-4.5] (1s)');
  assert.equal(line({ model: 'claude-haiku-4-5' }, { showAgentEffort: true }), '◐ review [haiku-4.5 ◔ medium] (1s)');
  assert.equal(line({}, { showAgentEffort: true, effortFormat: 'symbol' }), '◐ review [◔] (1s)');
  assert.equal(line({}, { showAgentEffort: true, effortFormat: 'text' }), '◐ review [medium] (1s)');
  assert.equal(line({ effort: '\x1b[31mHIGH' }, { showAgentEffort: true }), '◐ review [◑ high] (1s)');
  assert.equal(line({ effort: undefined }, { showAgentEffort: true }), '◐ review (1s)');
});

test('todos show the task in progress, or completion once every item is done', () => {
  const config = { display: { showTodos: true } };
  const todos = [{ content: 'Fix the bug', status: 'in_progress' }, { content: 'b', status: 'completed' }, { content: 'c', status: 'pending' }];
  assert.equal(lines(ctx({ transcript: { todos }, config }))[2], '▸ Fix the bug (1/3)');
  assert.equal(lines(ctx({ transcript: { todos: todos.slice(1) }, config })).length, 2, 'nothing in progress, not all done');
  assert.equal(lines(ctx({ transcript: { todos: [todos[1]] }, config }))[2], '✓ All todos complete (1/1)');
});

test('todo truncation does not leave half an emoji in the rendered line', () => {
  const prefix = 'a'.repeat(46);
  const transcript = { todos: [{ content: `${prefix}😀tail`, status: 'in_progress' }] };
  const config = { display: { showTodos: true } };
  assert.equal(lines(ctx({ transcript, config }))[2], `▸ ${prefix}... (0/1)`);
});

test('agent description truncation keeps joined emoji whole', () => {
  const prefix = 'a'.repeat(34);
  const transcript = { agents: [{ id: 'a', type: 'review', description: `${prefix}👩‍💻tail`, status: 'running', startTime: ago(SECOND) }] };
  const config = { display: { showAgents: true } };
  assert.equal(lines(ctx({ transcript, config }))[2], `◐ review: ${prefix}... (1s)`);
});

test('tool target and name truncation keep emoji whole', () => {
  const tools = [
    { id: '1', name: 'Edit', status: 'running', target: `${'a'.repeat(16)}😀.ts`, startTime: ago(SECOND) },
    { id: '2', name: 'mcp__x__abc😀def', status: 'running', startTime: ago(SECOND) },
  ];
  const config = { display: { showTools: true, toolNameMaxLength: 5 } };
  assert.equal(lines(ctx({ transcript: { tools }, config }))[2], `◐ Edit: ${'a'.repeat(16)}... | ◐ abc…`);
});

test('the environment line names failing MCP servers and respects environmentThreshold', () => {
  const counts = { claudeMdCount: 2, rulesCount: 3, mcpCount: 4, hooksCount: 1 };
  const transcript = { mcpErrors: ['github', 'linear', 'slack', 'notion'] };
  assert.equal(lines(ctx({ ...counts, transcript, config: { display: { showConfigCounts: true } } }))[2], '2 CLAUDE.md | 3 rules | 4 MCPs ⚠ github, linear, slack +1 | 1 hooks');
  assert.equal(lines(ctx({ claudeMdCount: 2, config: { display: { showConfigCounts: true, environmentThreshold: 5 } } })).length, 2);
  assert.equal(lines(ctx({ transcript: { mcpErrors: ['github'] }, config: { display: { showMcp: true } } }))[2], '⚠ github');
});

test('a failing MCP server name is cut on a grapheme boundary', () => {
  const name = 'A'.repeat(63) + '😀' + 'B';
  assert.equal(
    lines(ctx({ transcript: { mcpErrors: [name] }, config: { display: { showMcp: true } } }))[2],
    `⚠ ${'A'.repeat(63)}`,
  );
});

test('the session time line shows the start date and how long ago the last reply was', () => {
  const transcript = { sessionStart: new Date(2026, 8, 30, 9, 5), lastAssistantResponseAt: ago(2 * MINUTE + 5 * SECOND) };
  const config = { display: { showSessionStartDate: true, showLastResponseAt: true }, elementOrder: ['sessionTime'] };
  assert.deepEqual(lines(ctx({ transcript, config })), ['Started: 2026-09-30 09:05 │ Last reply: 2m ago']);
  setLanguage('zh-Hant');
  assert.match(lines(ctx({ transcript, config }))[0], /2m 前$/);
});

test('Chinese labels translate the session token summary in both layouts', () => {
  setLanguage('zh-Hans');
  const transcript = { sessionTokens: { inputTokens: 12345, outputTokens: 6789, cacheCreationTokens: 0, cacheReadTokens: 4321 } };
  const config = { display: { showSessionTokens: true } };
  assert.equal(lines(ctx({ transcript, config })).at(-1), '词元 23k (输入: 12k, 输出: 7k, 缓存: 4k)');
  assert.match(lines(ctx({ transcript, config: compact(config) }))[0], /\| 词元: 23k \(输入: 12k, 输出: 7k, 缓存: 4k\)$/);
});

test('the session token summary keeps its last line until elementOrder places it', () => {
  const transcript = { sessionTokens: { inputTokens: 12345, outputTokens: 6789, cacheCreationTokens: 0, cacheReadTokens: 4321 } };
  const tokens = 'Tokens 23k (in: 12k, out: 7k, cache: 4k)';
  const show = { showSessionTokens: true };
  assert.equal(lines(ctx({ transcript, config: { display: show } })).at(-1), tokens, 'the default order leaves it last');
  assert.equal(lines(ctx({ transcript, config: { display: show, elementOrder: ['project', 'context'] } })).at(-1), tokens, 'so does an older custom order');

  const merged = lines(ctx({
    transcript,
    config: { display: { ...show, mergeGroups: [['project', 'sessionTokens']] }, elementOrder: ['project', 'sessionTokens', 'context'] },
  }));
  assert.equal(merged.length, 2);
  assert.match(merged[0], new RegExp(`my-project .*│ ${tokens.replace(/[()]/g, '\\$&')}$`));
  assert.match(merged[1], /^Context/);

  const placed = { display: show, elementOrder: ['sessionTokens', 'project'] };
  assert.equal(lines(ctx({ transcript, config: placed }))[0], tokens);
  assert.deepEqual(lines(ctx({ transcript, config: { ...placed, display: {} } })).length, 1, 'placed but turned off draws nothing');
});

test('the last turn tokens show beside the session summary or on their own', () => {
  const transcript = {
    sessionTokens: { inputTokens: 12345, outputTokens: 6789, cacheCreationTokens: 0, cacheReadTokens: 4321 },
    lastTurnTokens: { inputTokens: 2, outputTokens: 4, cacheCreationTokens: 1663, cacheReadTokens: 49508 },
  };
  const both = { display: { showSessionTokens: true, showLastTurnTokens: true } };
  assert.equal(lines(ctx({ transcript, config: both })).at(-1), 'Tokens 23k (in: 12k, out: 7k, cache: 4k) │ Last turn 51k');
  assert.match(lines(ctx({ transcript, config: compact(both) }))[0], /\| tok: 23k \(in: 12k, out: 7k, cache: 4k\) │ Last turn 51k$/);
  assert.equal(lines(ctx({ transcript, config: { display: { showLastTurnTokens: true } } })).at(-1), 'Last turn 51k');
  assert.equal(lines(ctx({ transcript, config: { display: {} } })).length, 2, 'off by default');
  const empty = { ...transcript, lastTurnTokens: { inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0 } };
  assert.equal(lines(ctx({ transcript: empty, config: { display: { showLastTurnTokens: true } } })).length, 2, 'hidden before the first response');
});

test('the compactions count keeps its last line until elementOrder places it', () => {
  const transcript = { compactionCount: 2 };
  const show = { showCompactions: true };
  assert.equal(lines(ctx({ transcript, config: { display: show } })).at(-1), 'Compactions: 2', 'the default order leaves it last');
  assert.equal(lines(ctx({ transcript, config: { display: show, elementOrder: ['project', 'context'] } })).at(-1), 'Compactions: 2', 'so does an older custom order');

  const merged = lines(ctx({
    transcript,
    config: { display: { ...show, mergeGroups: [['context', 'compactions']] }, elementOrder: ['project', 'context', 'compactions'] },
  }));
  assert.equal(merged.length, 2);
  assert.match(merged[1], /^Context .*│ Compactions: 2$/);

  const placed = { display: show, elementOrder: ['compactions', 'project'] };
  assert.equal(lines(ctx({ transcript, config: placed }))[0], 'Compactions: 2');
  assert.equal(lines(ctx({ transcript: {}, config: placed })).length, 1, 'no compaction yet draws nothing');
  assert.equal(lines(ctx({ transcript, config: { ...placed, display: {} } })).length, 1, 'placed but turned off draws nothing');
});

test('cost keeps its first-line spot until elementOrder places it', () => {
  const stdin = { cost: { total_cost_usd: 1.2345 } };
  const show = { showCost: true };
  assert.match(lines(ctx({ stdin, config: { display: show } }))[0], /│ Cost \$1\.23$/, 'the default order keeps it on the first line');
  assert.match(lines(ctx({ stdin, config: { display: show, elementOrder: ['project', 'context'] } }))[0], /│ Cost \$1\.23$/, 'so does an older custom order');

  const placed = { display: show, elementOrder: ['project', 'cost', 'context'] };
  const [first, cost, context] = lines(ctx({ stdin, config: placed }));
  assert.doesNotMatch(first, /Cost/);
  assert.equal(cost, 'Cost $1.23');
  assert.match(context, /^Context/);
  assert.deepEqual(lines(ctx({ stdin, config: { ...placed, display: {} } })).length, 2, 'placed but turned off draws nothing');
});

test('wrap width: columns, then maxWidth, and forceMaxWidth overrides columns', () => {
  const long = ctx({ usageData: usage(), config: { maxWidth: 40 } });
  assert.equal(lines(long).length, 3, 'maxWidth applies when the width is unknown');
  assert.equal(lines(long, 120).length, 2, 'a known width wins over maxWidth');
  const forced = ctx({ usageData: usage(), config: { maxWidth: 40, forceMaxWidth: true } });
  assert.equal(lines(forced, 120).length, 3);
  assert.equal(lines(ctx({ usageData: usage() })).length, 2, 'no width, no wrapping');
});

test('untrusted text cannot emit terminal control sequences', () => {
  const hostile = '\x1b]52;c;ZXZpbA==\x07X\x1b[2J\u202E';
  const started = ago(MINUTE);
  for (const layout of [{}, compact()]) {
    const out = raw(ctx({
      stdin: { model: { display_name: hostile }, cwd: `/home/${hostile}`, session_name: hostile, workspace: { added_dirs: [`/a/${hostile}`], git_worktree: hostile } },
      transcript: {
        tools: [{ id: '1', name: hostile, target: hostile, status: 'running', startTime: started }, { id: '2', name: hostile, status: 'completed', startTime: started }],
        agents: [{ id: 'a', type: hostile, model: hostile, description: hostile, status: 'running', startTime: started }],
        todos: [{ content: hostile, status: 'in_progress' }],
        skills: [hostile],
        mcpErrors: [hostile],
        advisorModel: hostile,
      },
      gitStatus: { branch: hostile, isDirty: false, ahead: 0, behind: 0, fileStats: { modified: 1, added: 0, deleted: 0, untracked: 0, trackedFiles: [{ basename: hostile, fullPath: hostile, type: 'modified' }] } },
      config: {
        ...layout,
        gitStatus: { showFileStats: true, showWorktree: true },
        display: { showSessionName: true, showTools: true, showAgents: true, showTodos: true, showSkills: true, showMcp: true, showAdvisor: true },
      },
    })).join('\n');
    const visible = out.replace(/\x1b\[[0-9;]*m/g, '').replace(/\x1b\]8;;[^\x07\x1b]*\x1b\\/g, '');
    assert.doesNotMatch(visible, /[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e]/);
    assert.ok(!out.includes('\x1b]52'));
  }
});

test('peer name is opt-in, orderable and sanitized in both first-line layouts', () => {
  const peerName = 'my-project-ab';
  for (const lineLayout of ['expanded', 'compact']) {
    const config = { lineLayout, projectLineOrder: ['peerName', 'model'] };
    const first = (stdin = {}) => lines(ctx({ config, stdin, peerName }))[0];
    assert.doesNotMatch(first({ peer_name: 'hidden' }), /hidden|my-project-ab/);
    config.display = { showPeerName: true };
    assert.match(first(), /^@my-project-ab /);
    const line = first({ peer_name: ' @my\x1b[2J-\u202epeer\n ' });
    assert.match(line, /^@my-peer /);
    assert.doesNotMatch(line, /my-project-ab/);
    assert.match(first({ peer_name: '  ' }), /^@my-project-ab /);
  }
});

test('usageCautionThreshold adds a caution band below the warning band', () => {
  const display = { usageCautionThreshold: 50 };
  assert.ok(usageColour(49, display).includes(`${BRIGHT_BLUE}49%`));
  assert.ok(usageColour(50, display).includes(`${YELLOW}50%`));
  assert.ok(usageColour(74, display).includes(`${YELLOW}74%`));
  assert.ok(usageColour(60, display).includes(`${YELLOW}█`), 'the bar follows the same bands');
  assert.ok(usageColour(75, display).includes(`${BRIGHT_MAGENTA}75%`));
  assert.ok(usageColour(90, display).includes(`${RED}90%`));
  assert.ok(usageColour(60, { ...display, usageCautionThreshold: 0 }).includes(`${BRIGHT_BLUE}60%`), '0 turns the band off');
  assert.ok(usageColour(60).includes(`${BRIGHT_BLUE}60%`), 'off by default');
  const orange = '\x1b[38;5;208m';
  const colors = { usageCaution: 208 };
  assert.ok(raw(ctx({ usageData: usage({ fiveHour: 60, sevenDay: null }), config: { display, colors } })).join('\n').includes(`${orange}60%`));
});

test('the memory line keeps its fixed bands under a usage caution threshold', () => {
  const memory = { usedBytes: 6e9, totalBytes: 10e9, usedPercent: 60 };
  const config = { lineLayout: 'expanded', display: { showMemoryUsage: true, showUsage: false, usageCautionThreshold: 50 } };
  assert.ok(raw(ctx({ memoryUsage: memory, config })).join('\n').includes(`${BRIGHT_BLUE}60%`));
});

const openTasks = (...kinds) => kinds.map((kind) => ({ kind, startTime: ago(5 * MINUTE) }));

test('showAgentCount and showWorkflowCount add the running counts to the first line, zero included', () => {
  const transcript = { openTasks: openTasks('agent', 'workflow', 'agent') };
  const both = { display: { showAgentCount: true, showWorkflowCount: true } };
  assert.equal(lines(ctx({ transcript, config: both }))[0], '[Opus] │ my-project │ Agents: 2 │ Workflows: 1');
  assert.equal(lines(ctx({ config: both }))[0], '[Opus] │ my-project │ Agents: 0 │ Workflows: 0', 'zero shows, so the count is always there');
  assert.equal(lines(ctx({ transcript, config: { display: { showWorkflowCount: true } } }))[0], '[Opus] │ my-project │ Workflows: 1');
  assert.equal(lines(ctx({ transcript }))[0], '[Opus] │ my-project', 'off by default');
  assert.match(lines(ctx({ transcript, config: compact(both) }))[0], /my-project \| Agents: 2 \| Workflows: 1$/);
});

test('the running counts drop a task open for over 12 hours, a lost completion', () => {
  const transcript = { openTasks: [{ kind: 'agent', startTime: ago(13 * HOUR) }, ...openTasks('agent')] };
  const config = { display: { showAgentCount: true } };
  assert.equal(lines(ctx({ transcript, config }))[0], '[Opus] │ my-project │ Agents: 1');
});

test('projectLineOrder can move the running counts', () => {
  const config = { projectLineOrder: ['workflowCount', 'agentCount'], display: { showAgentCount: true, showWorkflowCount: true } };
  assert.equal(lines(ctx({ transcript: { openTasks: openTasks('workflow') }, config }))[0], 'Workflows: 1 │ Agents: 0 │ [Opus] │ my-project');
});
