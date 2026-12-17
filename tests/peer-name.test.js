import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readPeerName } from '../src/peer-name.ts';

function sessions(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hud-sessions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const record = (name, sessionId = 'target') => JSON.stringify({ sessionId, name });

test('peer name follows the matching session and its renames', (t) => {
  const dir = sessions(t);
  const file = path.join(dir, '1.json');
  writeFileSync(file, record('my-project-ab'));
  writeFileSync(path.join(dir, '2.json'), record('unrelated', 'other'));
  assert.equal(readPeerName(dir, 'target'), 'my-project-ab');
  writeFileSync(file, record('renamed'));
  assert.equal(readPeerName(dir, 'target'), 'renamed');
  assert.equal(readPeerName(dir, 'missing'), null);
});

test('newest matching PID wins even when the peer name was cleared', (t) => {
  const dir = sessions(t);
  const a = path.join(dir, '1.json');
  const b = path.join(dir, '2.json');
  writeFileSync(a, record('first'));
  writeFileSync(b, record('second'));
  utimesSync(b, 100, 100);
  assert.equal(readPeerName(dir, 'target'), 'first');
  utimesSync(a, 50, 50);
  assert.equal(readPeerName(dir, 'target'), 'second');
  for (const name of [undefined, '   ']) {
    writeFileSync(b, record(name));
    assert.equal(readPeerName(dir, 'target'), null);
  }
});

test('ignores missing, malformed and oversized records and invalid IDs', (t) => {
  const dir = sessions(t);
  assert.equal(readPeerName(path.join(dir, 'missing'), 'target'), null);
  const file = path.join(dir, '1.json');
  for (const id of [undefined, null, '', 123]) {
    writeFileSync(file, JSON.stringify({ sessionId: id, name: 'invalid' }));
    assert.equal(readPeerName(dir, id), null);
  }
  writeFileSync(file, '{');
  writeFileSync(path.join(dir, '2.txt'), record('ignored'));
  assert.equal(readPeerName(dir, 'target'), null);
  const limit = record('valid').padEnd(64 * 1024);
  writeFileSync(file, limit);
  assert.equal(readPeerName(dir, 'target'), 'valid');
  writeFileSync(file, limit + ' ');
  assert.equal(readPeerName(dir, 'target'), null);
});

test('skips linked session records', { skip: process.platform === 'win32' }, (t) => {
  const dir = sessions(t);
  const target = path.join(dir, 'other.txt');
  writeFileSync(target, record('linked'));
  symlinkSync(target, path.join(dir, '1.json'));
  assert.equal(readPeerName(dir, 'target'), null);
});

test('sanitizes peer names and caps them at a grapheme boundary', (t) => {
  const dir = sessions(t);
  const file = path.join(dir, '1.json');
  writeFileSync(file, record(' \x1b[31mmy\n-\u202eproject\x1b[0m '));
  assert.equal(readPeerName(dir, 'target'), 'my-project');
  writeFileSync(file, record('x'.repeat(79) + '😀tail'));
  assert.equal(readPeerName(dir, 'target'), 'x'.repeat(79));
});
