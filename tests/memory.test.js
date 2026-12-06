import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { createProbes } from '../collector.mjs';
import { formatBytes, getMemoryUsage, parseLinuxMeminfo, parseVmStat, readMemory } from '../src/memory.ts';

const linuxOnly = { skip: process.platform !== 'linux' };
const cgroupRoot = '/sys/fs/cgroup';
const gib = 1024 ** 3;

async function probeLinuxMemory(t, files) {
  const procFiles = {
    '/proc/meminfo': 'MemTotal: 16777216 kB\nMemAvailable: 12582912 kB\n',
    ...files,
  };
  t.mock.method(fs, 'statSync', (file) => {
    const text = procFiles[file];
    if (text === undefined) throw new Error(`Missing fixture file: ${file}`);
    return { isFile: () => true, size: Buffer.byteLength(text) };
  });
  t.mock.method(fs, 'readFileSync', (file) => procFiles[file]);
  const { memory } = await createProbes({ argv: [] })(['memory']);
  return getMemoryUsage(readMemory(memory));
}

test('Linux RAM uses the nearest cgroup with a memory limit and its own usage', linuxOnly, async (t) => {
  const slice = `${cgroupRoot}/user.slice`;
  const usage = await probeLinuxMemory(t, {
    '/proc/self/cgroup': '0::/user.slice/claude.scope\n',
    [`${slice}/claude.scope/memory.max`]: 'max\n',
    [`${slice}/claude.scope/memory.current`]: `${gib}\n`,
    [`${slice}/memory.max`]: `${8 * gib}\n`,
    [`${slice}/memory.current`]: `${2 * gib}\n`,
    [`${cgroupRoot}/memory.max`]: `${16 * gib}\n`,
    [`${cgroupRoot}/memory.current`]: `${4 * gib}\n`,
  });
  assert.deepEqual(usage, { totalBytes: 8 * gib, usedBytes: 2 * gib, freeBytes: 6 * gib, usedPercent: 25 });
});

test('Linux RAM uses a cgroup namespace root limit and accepts zero usage', linuxOnly, async (t) => {
  const usage = await probeLinuxMemory(t, {
    '/proc/self/cgroup': '0::/\n',
    [`${cgroupRoot}/memory.max`]: `${4 * gib}\n`,
    [`${cgroupRoot}/memory.current`]: '0\n',
  });
  assert.deepEqual(usage, { totalBytes: 4 * gib, usedBytes: 0, freeBytes: 4 * gib, usedPercent: 0 });
});

test('Linux RAM falls back to MemAvailable when cgroup memory is unavailable', linuxOnly, async (t) => {
  const expected = { totalBytes: 16 * gib, usedBytes: 4 * gib, freeBytes: 12 * gib, usedPercent: 25 };
  await t.test('no cgroup v2 membership', async (t) => {
    assert.deepEqual(await probeLinuxMemory(t, { '/proc/self/cgroup': '5:memory:/legacy\n' }), expected);
  });
  await t.test('unlimited cgroup', async (t) => {
    const usage = await probeLinuxMemory(t, {
      '/proc/self/cgroup': '0::/claude.scope\n',
      [`${cgroupRoot}/claude.scope/memory.max`]: 'max\n',
    });
    assert.deepEqual(usage, expected);
  });
  await t.test('zero hard limit even when an ancestor has a positive limit', async (t) => {
    const usage = await probeLinuxMemory(t, {
      '/proc/self/cgroup': '0::/claude.scope\n',
      [`${cgroupRoot}/claude.scope/memory.max`]: '0\n',
      [`${cgroupRoot}/claude.scope/memory.current`]: '0\n',
      [`${cgroupRoot}/memory.max`]: `${4 * gib}\n`,
      [`${cgroupRoot}/memory.current`]: `${gib}\n`,
    });
    assert.deepEqual(usage, expected);
  });
  await t.test('limit without a readable usage value', async (t) => {
    const usage = await probeLinuxMemory(t, {
      '/proc/self/cgroup': '0::/claude.scope\n',
      [`${cgroupRoot}/claude.scope/memory.max`]: `${4 * gib}\n`,
    });
    assert.deepEqual(usage, expected);
  });
});

test('getMemoryUsage returns coarse system RAM usage with clamped values', async () => {
  const memoryUsage = getMemoryUsage({
    totalBytes: 16 * 1024 ** 3,
    freeBytes: 20 * 1024 ** 3,
  });

  assert.deepEqual(memoryUsage, {
    totalBytes: 16 * 1024 ** 3,
    usedBytes: 0,
    freeBytes: 16 * 1024 ** 3,
    usedPercent: 0,
  });
});

test('readMemory uses the OS accounting it was given, else os.freemem()', () => {
  assert.deepEqual(readMemory({ meminfo: 'MemTotal: 100 kB\nMemAvailable: 40 kB\n' }), { totalBytes: 102400, freeBytes: 40960 });
  const totalBytes = os.totalmem();
  const vmStat = 'Mach Virtual Memory Statistics: (page size of 4096 bytes)\nPages active: 10.\nPages wired down: 5.\n';
  assert.deepEqual(readMemory({ vmStat }), { totalBytes, freeBytes: totalBytes - 15 * 4096 });
  for (const facts of [null, {}, { meminfo: 'garbage' }]) assert.equal(readMemory(facts).totalBytes, totalBytes);
});

test('parseVmStat parses vm_stat output correctly', () => {
  const output = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                             2588951.
Pages active:                            253775.
Pages inactive:                          246498.
Pages speculative:                        35498.
Pages throttled:                              0.
Pages wired down:                        195488.
Pages purgeable:                          14994.
"Translation faults":                 894498389.
Pages copy-on-write:                   26696671.
Pages zero filled:                    416498538.
Pages reactivated:                     13299498.
Pages purged:                           5765498.
File-backed pages:                       156498.
Anonymous pages:                         343775.
Pages stored in compressor:              498775.
Pages occupied by compressor:            115488.
Decompressions:                        42498775.
Compressions:                          58498775.
Pageins:                               84498775.
Pageouts:                               1498775.
Swapins:                                      0.
Swapouts:                                     0.`;
  const result = parseVmStat(output);
  assert.deepEqual(result, { pageSize: 16384, active: 253775, wired: 195488 });
});

test('parseVmStat returns null for empty string', () => {
  assert.equal(parseVmStat(''), null);
});

test('parseVmStat returns null for malformed output', () => {
  assert.equal(parseVmStat('not valid vm_stat output'), null);
});

test('parseLinuxMeminfo uses MemAvailable for Linux free memory', () => {
  const output = `MemTotal:       31982940 kB
MemFree:         7105992 kB
MemAvailable:   18290212 kB
Buffers:          372008 kB`;

  assert.deepEqual(parseLinuxMeminfo(output), {
    totalBytes: 31982940 * 1024,
    freeBytes: 18290212 * 1024,
  });
});

test('parseLinuxMeminfo returns null without MemAvailable', () => {
  const output = `MemTotal:       31982940 kB
MemFree:         7105992 kB`;

  assert.equal(parseLinuxMeminfo(output), null);
});

test('macOS memory calculation: 16GB total, active+wired via vm_stat → 43%', async () => {
  const totalBytes = 16 * 1024 ** 3;
  const usedBytes = (253775 + 195488) * 16384;
  const memoryUsage = getMemoryUsage({
    totalBytes,
    freeBytes: totalBytes - usedBytes,
  });
  assert.equal(memoryUsage.usedPercent, 43);
  assert.equal(memoryUsage.usedBytes, usedBytes);
});

test('formatBytes formats human-readable units for memory line display', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(10 * 1024 ** 3), '10 GB');
});
