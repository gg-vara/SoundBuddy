// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, test } from 'bun:test';
import { appendLog, applyEvent, clock, fromNativeState, type LogMessage, maxLogEntries, trackProgress, trackTime } from '../src/state';
import { nativeState } from './fixtures';

const message = (text: string): LogMessage => ({ text, kind: 'standard', time: 0 });

describe('appendLog', () => {
  test('appends', () => {
    expect(appendLog([message('a')], message('b'), false).map(m => m.text)).toEqual(['a', 'b']);
  });

  test('replaces the last message, as a progress', () => {
    expect(appendLog([message('a'), message('1 %')], message('2 %'), true).map(m => m.text)).toEqual(['a', '2 %']);
  });

  test('replacing in an empty log appends', () => {
    expect(appendLog([], message('a'), true).map(m => m.text)).toEqual(['a']);
  });

  test('keeps the last messages only', () => {
    const full = Array.from({ length: maxLogEntries }, (_, i) => message(String(i)));
    const log = appendLog(full, message('new'), false);
    expect(log).toHaveLength(maxLogEntries);
    expect(log[0].text).toBe('1');
    expect(log.at(-1)?.text).toBe('new');
  });
});

describe('applyEvent', () => {
  const data = fromNativeState(nativeState());

  test('a new run clears its log only', () => {
    const before = applyEvent(data, { type: 'log', tab: 'shout', message: message('old'), replaceLast: false });
    const after = applyEvent(before, { type: 'run', tab: 'shout', running: true, newLog: true });
    expect(after.logs.shout).toEqual([]);
    expect(after.running.shout).toBe(true);
    expect(after.logs.feeder).toBe(before.logs.feeder);
  });

  test('the end of a run keeps its log', () => {
    const before = applyEvent(data, { type: 'log', tab: 'feeder', message: message('done'), replaceLast: false });
    const after = applyEvent(before, { type: 'run', tab: 'feeder', running: false, newLog: false });
    expect(after.logs.feeder.map(m => m.text)).toEqual(['done']);
    expect(after.running.feeder).toBe(false);
  });

  test('settings carry whether the platform can be opened', () => {
    const settings = { ...data.settings, platformHostUrl: '' };
    const after = applyEvent(data, { type: 'settings', settings, canOpenPlatform: false });
    expect(after.settings.platformHostUrl).toBe('');
    expect(after.canOpenPlatform).toBe(false);
  });

  test('a panel requested by the application waits to be opened', () => {
    expect(applyEvent(data, { type: 'panel', panel: 'about' }).requestedPanel).toBe('about');
  });

  test('an answer stands while the login is checked again', () => {
    const answered = applyEvent(data, { type: 'status', status: { text: 'Logged as "user"', connectivity: 'connected' } });
    const checking = { type: 'status', status: { text: 'Asking...', connectivity: 'checking' } } as const;
    expect(applyEvent(answered, checking).status).toEqual(answered.status);
    // but not the lack of one
    expect(applyEvent(data, checking).status.connectivity).toBe('checking');
  });

  test('a check which changes nothing is told, unlike one which does', () => {
    const library = { tracks: 10, leftOut: 2, sent: false, checkedAt: 1 };
    const run = (from: typeof data, read: typeof library, failure = '') => {
      const step = { step: 'reading', failedStep: null, failure: '' } as const;
      const reading = applyEvent({ ...from, notice: null }, { type: 'libraryRun', run: step });
      const done = failure ? reading : applyEvent(reading, { type: 'library', library: read });
      return applyEvent(done, { type: 'libraryRun', run: { step: null, failedStep: failure ? 'reading' : null, failure } });
    };
    const first = run(data, library);
    expect(first.notice).toBeNull();
    expect(run(first, { ...library, checkedAt: 2 }).notice).toEqual({ kind: 'unchanged' });
    expect(run(first, { ...library, leftOut: 1 }).notice).toBeNull();

    const failed = run(first, library, 'why');
    expect(failed.notice).toBeNull();
    expect(run(failed, library, 'why').notice).toEqual({ kind: 'sameFailure' });
    expect(run(failed, library).notice).toBeNull();
  });

  test('the same answer about updates is only told when asked for', () => {
    const answer = { type: 'update', searching: false, result: { kind: 'upToDate', version: '', error: '' } } as const;
    const once = applyEvent(data, answer);
    expect(applyEvent(once, answer).notice).toBeNull();
    expect(applyEvent({ ...once, updatesAsked: true }, answer).notice).toEqual({ kind: 'unchanged' });
  });

  test('does not change the data it is given', () => {
    const copy = structuredClone(data);
    applyEvent(data, { type: 'log', tab: 'shout', message: message('x'), replaceLast: true });
    expect(data).toEqual(copy);
  });
});

describe('trackProgress', () => {
  const shout = { name: 'Teardrop', duration: 100, playerPositionMS: 25_000, playerState: true };

  test('position over duration, going on while playing', () => {
    expect(trackProgress(shout, 0)).toBe(0.25);
    expect(trackProgress(shout, 10_000)).toBe(0.35);
  });

  test('its time goes on as well, never past the end', () => {
    expect(trackTime(shout, 10_000)).toEqual({ position: 35, duration: 100 });
    expect(trackTime(shout, 1_000_000)).toEqual({ position: 100, duration: 100 });
    expect(trackTime({ ...shout, playerState: false }, 10_000)).toEqual({ position: 25, duration: 100 });
    expect(trackTime({ ...shout, duration: 0 }, 0)).toBeNull();
    expect(trackTime(null, 0)).toBeNull();
  });

  test('times are written as players do', () => {
    expect([0, 48.9, 60, 725, 3723].map(clock)).toEqual(['0:00', '0:48', '1:00', '12:05', '1:02:03']);
  });

  test('stays still while paused, and within bounds', () => {
    expect(trackProgress({ ...shout, playerState: false }, 10_000)).toBe(0.25);
    expect(trackProgress(shout, 1_000_000)).toBe(1);
  });

  test('nothing without a track or a duration', () => {
    expect(trackProgress(null, 0)).toBe(0);
    expect(trackProgress({ date: 'x' }, 0)).toBe(0);
    expect(trackProgress({ ...shout, duration: 0 }, 0)).toBe(0);
  });
});
