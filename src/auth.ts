import * as fs from 'node:fs';
import type { Login } from './channel.ts';
import { displayLabel } from './utils/sanitize.ts';
import { truncateString } from './utils/truncate.ts';

/**
 * Authentication info for the current Claude Code login, derived from the
 * `oauthAccount` block Claude Code persists in ~/.claude.json, or
 * $CLAUDE_CONFIG_DIR/.claude.json when the config directory is overridden.
 *
 *   method: human-readable auth/plan label (e.g. "Claude Max 20x", "OAuth", "API Key")
 *   user:   account identifier (email local part, falling back to displayName)
 *   email:  the full email address, for display.authUserFullEmail
 */
export interface AuthInfo {
  method: string | null;
  user: string | null;
  email: string | null;
}

const EMPTY_AUTH_INFO: AuthInfo = { method: null, user: null, email: null };
const API_KEY_AUTH_INFO: AuthInfo = { method: 'API Key', user: null, email: null };
const OAUTH_AUTH_INFO: AuthInfo = { method: 'OAuth', user: null, email: null };
const AUTH_VALUE_MAX_LEN = 128;

// Values from claude.json are sanitized so they can never smuggle escape sequences into the terminal.
function readString(obj: Record<string, unknown>, key: string): string | null {
  return displayLabel(obj[key], AUTH_VALUE_MAX_LEN) || null;
}

/**
 * Formats an organizationType value into a display label:
 * "claude_max" → "Claude Max", "claude_pro" → "Claude Pro".
 */
function formatOrgType(orgType: string): string {
  return orgType
    .split('_')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Extracts a multiplier suffix from a rate-limit tier value:
 * "default_claude_max_20x" → "20x". Returns null when no tier is encoded.
 */
function extractTierSuffix(rateLimitTier: string): string | null {
  const match = /_(\d+x)$/i.exec(rateLimitTier);
  return match ? match[1] : null;
}

/**
 * Derives auth info from the parsed contents of claude.json, in Claude Code's own order: the API key,
 * then CLAUDE_CODE_OAUTH_TOKEN, then the stored login. `subscriber` says stdin carried subscription
 * rate limits, which an API-key session never has, so it overrules the key.
 * Pure so it can be tested without touching the filesystem.
 */
export function deriveAuthInfo(claudeJson: unknown, login: Login, subscriber: boolean): AuthInfo {
  const root = (claudeJson && typeof claudeJson === 'object')
    ? claudeJson as Record<string, unknown>
    : null;
  const account = (root?.oauthAccount && typeof root.oauthAccount === 'object')
    ? root.oauthAccount as Record<string, unknown>
    : null;

  // oauthAccount can remain in claude.json after a switch to an API key, so an approved key beats it.
  const onlyKey = login.apiKey === 'unanswered' && !account && !login.oauthToken;
  if (!subscriber && (login.apiKey === 'approved' || onlyKey)) {
    return API_KEY_AUTH_INFO;
  }
  // The token may belong to another account than the stored login, so name neither.
  if (login.oauthToken) {
    return OAUTH_AUTH_INFO;
  }
  if (!account) {
    return subscriber ? OAUTH_AUTH_INFO : EMPTY_AUTH_INFO;
  }

  let method = 'OAuth';
  const orgType = readString(account, 'organizationType');
  if (orgType) {
    method = formatOrgType(orgType);
    const rateLimitTier = readString(account, 'organizationRateLimitTier');
    const tier = rateLimitTier ? extractTierSuffix(rateLimitTier) : null;
    if (tier && !method.toLowerCase().includes(tier.toLowerCase())) {
      method += ` ${tier}`;
    }
  }

  const email = readString(account, 'emailAddress');
  const user = email ? email.split('@')[0] : readString(account, 'displayName');

  return { method, user, email };
}

export function readAuthInfo(claudeJson: string, login: Login, subscriber: boolean): AuthInfo {
  let root: unknown = null;
  try {
    root = JSON.parse(fs.readFileSync(claudeJson, 'utf8'));
  } catch { /* no readable claude.json, so no stored login */ }
  return deriveAuthInfo(root, login, subscriber);
}

export function truncateUser(user: string, maxLength: number): string {
  if (maxLength <= 0 || user.length <= maxLength) {
    return user;
  }
  return `${truncateString(user, maxLength, '')}…`;
}

/**
 * Builds the standalone auth segment for the end of the first HUD line,
 * honoring the showAuth / showAuthUser / authUserFullEmail / authUserLength display settings.
 * Returns e.g. "Claude Max 20x · yukinosh…", or null when nothing to show.
 */
export function formatAuthSegment(
  info: AuthInfo | null | undefined,
  display: { showAuth?: boolean; showAuthUser?: boolean; authUserFullEmail?: boolean; authUserLength?: number } | undefined,
): string | null {
  if (!info) {
    return null;
  }

  const parts: string[] = [];
  if (display?.showAuth && info.method) {
    parts.push(info.method);
  }
  const user = display?.authUserFullEmail && info.email ? info.email : info.user;
  if (display?.showAuthUser && user) {
    parts.push(truncateUser(user, display?.authUserLength ?? 8));
  } else if (display?.showAuthUser && parts.length === 0 && info.method) {
    parts.push(info.method);
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}
