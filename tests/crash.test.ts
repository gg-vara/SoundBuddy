// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What a crash of the real executable leaves (src/helpers/CrashReport.win.cpp), crashed on purpose (--simulate-crash).
// SOUNDBUDDY_EXE is set by tests/CMakeLists.txt

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EXE = process.env.SOUNDBUDDY_EXE as string;
const dataDir = mkdtempSync(join(tmpdir(), 'soundbuddy-crash-'));
const crashes = join(dataDir, 'crashes');

afterAll(() => rmSync(dataDir, { recursive: true, force: true }));

const crash = () => Bun.spawnSync([EXE, '--data-dir', dataDir, '--simulate-crash'], { stdout: 'ignore', stderr: 'ignore' });
const files = (suffix: string) => readdirSync(crashes).filter(name => name.endsWith(suffix));

test('a crash leaves a report and a minidump', () => {
  // ended by the crash (Bun does not tell its exception code)
  expect(crash().exitCode).not.toBe(0);

  const [report] = files('.new.txt');
  expect(report).toBeDefined();
  const text = readFileSync(join(crashes, report as string), 'utf8');
  expect(text).toContain('crashed');
  expect(text).toContain('thread : ');
  expect(text).toContain('"simulated crash"');
  expect(text).toContain('exception : 0xC0000005');
  // module+offset frames, which the symbols of the release read back
  expect(text).toMatch(/^ {2}SoundBuddy\.exe\+0x[0-9a-f]+$/m);

  const [dump] = files('.dmp');
  expect(dump).toBeDefined();
  expect(statSync(join(crashes, dump as string)).size).toBeGreaterThan(0);
});

test('the next start writes the report to the log', async () => {
  // a crash a second later : reports are named after their second
  await Bun.sleep(1100);
  crash();

  const log = readFileSync(join(dataDir, 'logs', 'soundbuddy.log'), 'utf8');
  expect(log).toContain('A previous run crashed');
  expect(log).toContain('"simulated crash"');
  // logged once : kept as .txt, the new one waiting for the next start
  expect(files('.new.txt')).toHaveLength(1);
  expect(files('.txt').length).toBe(2);
});
