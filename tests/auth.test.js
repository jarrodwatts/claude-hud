import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { runCage } from '../hud.mjs';
import { stripAnsi } from '../src/render/ansi.ts';
import { deriveAuthInfo, readAuthInfo as read, truncateUser, formatAuthSegment } from '../src/auth.ts';
import { claudePaths, loginFacts } from '../collector.mjs';

const NO_KEY = { apiKey: null, oauthToken: false };
const readAuthInfo = () => {
  const paths = claudePaths(process.env);
  return read(paths.claudeJson, loginFacts(paths, process.env), false);
};

const MAX_ACCOUNT = {
  oauthAccount: {
    emailAddress: 'someone.long@example.com',
    displayName: 'Some One',
    organizationType: 'claude_max',
    organizationRateLimitTier: 'default_claude_max_20x',
  },
};

test('deriveAuthInfo formats claude_max with rate-limit tier', () => {
  const info = deriveAuthInfo(MAX_ACCOUNT, NO_KEY, false);
  assert.equal(info.method, 'Claude Max 20x');
  assert.equal(info.user, 'someone.long');
});

test('deriveAuthInfo formats claude_pro without tier', () => {
  const info = deriveAuthInfo({
    oauthAccount: {
      emailAddress: 'a@b.com',
      organizationType: 'claude_pro',
      organizationRateLimitTier: 'default_claude_pro',
    },
  }, NO_KEY, false);
  assert.equal(info.method, 'Claude Pro');
  assert.equal(info.user, 'a');
});

test('deriveAuthInfo falls back to displayName without email', () => {
  const info = deriveAuthInfo({
    oauthAccount: {
      displayName: 'Some One',
      organizationType: 'claude_enterprise',
    },
  }, NO_KEY, false);
  assert.equal(info.method, 'Claude Enterprise');
  assert.equal(info.user, 'Some One');
});

test('deriveAuthInfo names the login Claude Code is really using', () => {
  const method = (json, apiKey, oauthToken = false, subscriber = false) =>
    deriveAuthInfo(json, { apiKey, oauthToken }, subscriber).method;
  assert.equal(method(MAX_ACCOUNT, 'approved'), 'API Key', 'an approved key beats the stored login');
  assert.equal(method(MAX_ACCOUNT, 'rejected'), 'Claude Max 20x', 'a declined key is not in use');
  assert.equal(method(MAX_ACCOUNT, 'unanswered'), 'Claude Max 20x', 'nor is one nobody approved');
  assert.equal(method(MAX_ACCOUNT, 'approved', false, true), 'Claude Max 20x', 'subscription limits prove the subscription');
  assert.equal(method({}, 'unanswered'), 'API Key', 'no other login');
  assert.equal(method({}, 'rejected'), null);
  assert.equal(method(MAX_ACCOUNT, null, true), 'OAuth', 'the token may be another account');
  assert.equal(method({}, 'rejected', false, true), 'OAuth');
});

// The whole path, with a real claude.json: hud.mjs compares the key, caged logic renders the answer.
test('the HUD shows the email, OAuth or API Key, whichever login is in use', async () => {
  const configDir = await mkdtemp(path.join(tmpdir(), 'claude-hud-auth-e2e-'));
  const key = 'sk-ant-api03-0123456789abcdefghijABCDEFGHIJ';
  const render = async (claudeJson, extraEnv) => {
    await writeFile(path.join(configDir, '.claude.json'), JSON.stringify(claudeJson));
    const { lines } = await runCage({
      stdin: { cwd: configDir, model: { display_name: 'Opus' }, context_window: { used_percentage: 1, context_window_size: 200000 } },
      env: { HOME: configDir, CLAUDE_CONFIG_DIR: configDir, ...extraEnv },
    });
    return lines.map(stripAnsi).join('\n');
  };
  const answered = (answer) => ({ ...MAX_ACCOUNT, customApiKeyResponses: { [answer]: [key.slice(-20)] } });

  try {
    await mkdir(path.join(configDir, 'plugins', 'claude-hud'), { recursive: true });
    await writeFile(path.join(configDir, 'plugins', 'claude-hud', 'config.json'),
      JSON.stringify({ display: { showAuthUser: true, authUserFullEmail: true, authUserLength: 0 } }));

    const declined = await render(answered('rejected'), { ANTHROPIC_API_KEY: key });
    assert.match(declined, /someone\.long@example\.com/);
    assert.doesNotMatch(declined, /API Key/);

    const approved = await render(answered('approved'), { ANTHROPIC_API_KEY: key });
    assert.match(approved, /API Key/);
    assert.doesNotMatch(approved, /example\.com/);

    assert.match(await render(answered('approved'), { ANTHROPIC_API_KEY: `${key}-other` }), /someone\.long@example\.com/);
    assert.match(await render({}, { CLAUDE_CODE_OAUTH_TOKEN: 'fake' }), /OAuth/);
  } finally {
    await rm(configDir, { recursive: true, force: true });
  }
});

test('deriveAuthInfo returns nulls for missing/invalid input', () => {
  assert.deepEqual(deriveAuthInfo(null, NO_KEY, false), { method: null, user: null, email: null });
  assert.deepEqual(deriveAuthInfo('junk', NO_KEY, false), { method: null, user: null, email: null });
  assert.deepEqual(deriveAuthInfo({ oauthAccount: 42 }, NO_KEY, false), { method: null, user: null, email: null });
});

test('deriveAuthInfo strips ANSI sequences and control characters from values', () => {
  const info = deriveAuthInfo({
    oauthAccount: {
      emailAddress: 'evil\x1b[31m@example.com',
      organizationType: 'claude_max',
    },
  }, NO_KEY, false);
  assert.equal(info.user, 'evil');
});

test('readAuthInfo honors CLAUDE_CONFIG_DIR and handles unreadable profiles', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'claude-hud-auth-test-'));
  const configDir = path.join(tempDir, 'profile');

  try {
    process.env.CLAUDE_CONFIG_DIR = configDir;
    await mkdir(configDir, { recursive: true });

    assert.deepEqual(readAuthInfo(), { method: null, user: null, email: null });

    // Claude Code keeps claude.json INSIDE the overridden config directory.
    const jsonPath = path.join(configDir, '.claude.json');
    await writeFile(jsonPath, JSON.stringify(MAX_ACCOUNT), 'utf8');
    assert.deepEqual(readAuthInfo(), { method: 'Claude Max 20x', user: 'someone.long', email: 'someone.long@example.com' });

    await writeFile(jsonPath, '{invalid', 'utf8');
    assert.deepEqual(readAuthInfo(), { method: null, user: null, email: null });
  } finally {
    delete process.env.CLAUDE_CONFIG_DIR;
    delete process.env.ANTHROPIC_API_KEY;
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('readAuthInfo reports an API key without requiring an oauth profile', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'claude-hud-auth-key-test-'));

  try {
    process.env.CLAUDE_CONFIG_DIR = path.join(tempDir, 'missing');
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    assert.deepEqual(readAuthInfo(), { method: 'API Key', user: null, email: null });
  } finally {
    delete process.env.CLAUDE_CONFIG_DIR;
    delete process.env.ANTHROPIC_API_KEY;
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('truncateUser truncates with ellipsis and honors 0 = full', () => {
  assert.equal(truncateUser('yukinoshita.reimu', 8), 'yukinosh…');
  assert.equal(truncateUser('short', 8), 'short');
  assert.equal(truncateUser('yukinoshita.reimu', 0), 'yukinoshita.reimu');
  assert.equal(truncateUser('Jarrod 😀x', 8), 'Jarrod …');
});

test('formatAuthSegment joins method and truncated user', () => {
  const info = deriveAuthInfo(MAX_ACCOUNT, NO_KEY, false);
  assert.equal(
    formatAuthSegment(info, { showAuth: true, showAuthUser: true, authUserLength: 8 }),
    'Claude Max 20x · someone.…',
  );
  assert.equal(
    formatAuthSegment(info, { showAuth: true, showAuthUser: false }),
    'Claude Max 20x',
  );
  assert.equal(
    formatAuthSegment(info, { showAuth: false, showAuthUser: true, authUserLength: 0 }),
    'someone.long',
  );
  assert.equal(formatAuthSegment(info, { showAuth: false, showAuthUser: false }), null);
  assert.equal(formatAuthSegment(null, { showAuth: true, showAuthUser: true }), null);
});

test('authUserFullEmail shows the whole email address (#864)', () => {
  const info = deriveAuthInfo(MAX_ACCOUNT, NO_KEY, false);
  assert.equal(
    formatAuthSegment(info, { showAuth: true, showAuthUser: true, authUserFullEmail: true, authUserLength: 0 }),
    'Claude Max 20x · someone.long@example.com',
  );
  assert.equal(
    formatAuthSegment(info, { showAuthUser: true, authUserFullEmail: true, authUserLength: 8 }),
    'someone.…',
  );
  // Without an email there is nothing fuller to show, so the display name stays.
  const named = deriveAuthInfo({ oauthAccount: { displayName: 'Some One' } }, NO_KEY, false);
  assert.equal(formatAuthSegment(named, { showAuthUser: true, authUserFullEmail: true, authUserLength: 0 }), 'Some One');
  // Off by default.
  assert.equal(formatAuthSegment(info, { showAuthUser: true, authUserLength: 0 }), 'someone.long');
});

// --- derived-auth caching -------------------------------------------------
// claude.json is the user's entire CLI config and grows with project history.
// The status line runs on every interaction, so an uncached parse is paid per
// tick. These tests exist because a cache that silently does nothing is still
// CORRECT, just slow -- a performance property with no test regresses unnoticed.

test('readAuthInfo re-parses when claude.json actually changes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hud-auth-bust-'));
  const configDir = path.join(dir, '.claude');
  const fsSync = await import('node:fs');

  try {
    process.env.CLAUDE_CONFIG_DIR = configDir;
    fsSync.mkdirSync(configDir, { recursive: true });
    const jsonPath = path.join(configDir, '.claude.json');
    await writeFile(jsonPath, JSON.stringify(MAX_ACCOUNT), 'utf8');
    assert.equal(readAuthInfo().user, 'someone.long');

    await writeFile(jsonPath, JSON.stringify({
      oauthAccount: { emailAddress: 'other@example.com', organizationType: 'claude_pro' },
    }), 'utf8');
    const future = new Date(Date.now() + 5000);
    fsSync.utimesSync(jsonPath, future, future);

    assert.equal(readAuthInfo().user, 'other', 'a changed file must bust the cache');
  } finally {
    delete process.env.CLAUDE_CONFIG_DIR;
    delete process.env.ANTHROPIC_API_KEY;
    await rm(dir, { recursive: true, force: true });
  }
});

// Size is in the key alongside mtime because two writes can land in the same
// millisecond. Hard to provoke by racing the clock, so the entry is forged.
test('readAuthInfo detects same-size rewrites with a restored mtime', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hud-auth-ctime-'));
  const configDir = path.join(dir, '.claude');
  const fsSync = await import('node:fs');

  try {
    process.env.CLAUDE_CONFIG_DIR = configDir;
    fsSync.mkdirSync(configDir, { recursive: true });
    const jsonPath = path.join(configDir, '.claude.json');
    const first = JSON.stringify(MAX_ACCOUNT);
    const second = first.replace('someone.long', 'another.long');
    assert.equal(first.length, second.length);
    await writeFile(jsonPath, first, 'utf8');
    assert.equal(readAuthInfo().user, 'someone.long');

    const originalStat = fsSync.statSync(jsonPath);
    await writeFile(jsonPath, second, 'utf8');
    fsSync.utimesSync(jsonPath, originalStat.atime, originalStat.mtime);

    assert.equal(readAuthInfo().user, 'another.long');
  } finally {
    delete process.env.CLAUDE_CONFIG_DIR;
    delete process.env.ANTHROPIC_API_KEY;
    await rm(dir, { recursive: true, force: true });
  }
});
