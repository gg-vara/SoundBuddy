// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, test } from 'bun:test';
import { createActor, waitFor } from 'xstate';
import { pageMachine, regionState } from '../src/machine';
import type { NativeEvent, NativeState } from '../src/state';
import { type FakeNative, fakeNative, nativeState } from './fixtures';

// the page, loaded with "state"
async function loadedPage(state: NativeState = nativeState(), native: FakeNative = fakeNative()) {
  const page = createActor(pageMachine.provide({ delays: { answerTimeout: 50, progressAfter: 20, progressAtLeast: 60 } }), {
    input: { native, texts: ['Stop'] },
  });
  page.start();
  native.answerReady(state);
  await waitFor(page, snapshot => snapshot.matches('ready'));
  const receive = (event: NativeEvent) => page.send({ type: 'native.event', event });
  return { page, native, receive };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('loading', () => {
  test('events received meanwhile are applied after the state', async () => {
    const native = fakeNative();
    const page = createActor(pageMachine, { input: { native, texts: [] } }).start();
    page.send({ type: 'native.event', event: { type: 'run', tab: 'shout', running: true, newLog: true } });
    page.send({
      type: 'native.event',
      event: { type: 'log', tab: 'shout', message: { text: 'Listening', kind: 'standard', time: 1 }, replaceLast: false },
    });
    expect(page.getSnapshot().matches('loading')).toBe(true);

    native.answerReady(nativeState());
    await waitFor(page, snapshot => snapshot.matches('ready'));
    const { data } = page.getSnapshot().context;
    expect(data?.running.shout).toBe(true);
    expect(data?.logs.shout.map(m => m.text)).toEqual(['Listening']);
    expect(regionState(page.getSnapshot(), 'shout')).toBe('running');
  });

  test('a failed load is reported', async () => {
    const native = { ...fakeNative(), ready: () => Promise.reject(new Error('no bridge')) };
    const page = createActor(pageMachine, { input: { native, texts: [] } }).start();
    await waitFor(page, snapshot => snapshot.matches('failed'));
    expect(page.getSnapshot().context.error).toContain('no bridge');
  });

  test('workers already running show as running', async () => {
    const state = nativeState({ tabs: { shout: { running: false, log: [] }, feeder: { running: true, log: [] } } });
    const { page } = await loadedPage(state);
    expect(regionState(page.getSnapshot(), 'shout')).toBe('idle');
    expect(regionState(page.getSnapshot(), 'feeder')).toBe('running');
  });
});

describe('workers', () => {
  test('a start is asked once, however many clicks', async () => {
    const { page, native } = await loadedPage();
    page.send({ type: 'ui.start', tab: 'shout' });
    page.send({ type: 'ui.start', tab: 'shout' });
    expect(native.commands).toEqual([['runShouts', null]]);
    expect(regionState(page.getSnapshot(), 'shout')).toBe('starting');
  });

  test('starts, then stops, as the application tells', async () => {
    const { page, native, receive } = await loadedPage();
    page.send({ type: 'ui.start', tab: 'shout' });
    receive({ type: 'run', tab: 'shout', running: true, newLog: true });
    expect(regionState(page.getSnapshot(), 'shout')).toBe('running');

    page.send({ type: 'ui.stop', tab: 'shout' });
    page.send({ type: 'ui.stop', tab: 'shout' });
    expect(regionState(page.getSnapshot(), 'shout')).toBe('stopping');
    receive({ type: 'run', tab: 'shout', running: false, newLog: false });
    expect(regionState(page.getSnapshot(), 'shout')).toBe('idle');
    expect(native.commands.map(([name]) => name)).toEqual(['runShouts', 'stopShouts']);
  });

  test('a start the application never answers is given up', async () => {
    const { page } = await loadedPage();
    page.send({ type: 'ui.start', tab: 'feeder' });
    await sleep(80);
    expect(regionState(page.getSnapshot(), 'feeder')).toBe('idle');
  });

  test('a worker started by the application shows as running', async () => {
    const { page, receive } = await loadedPage();
    receive({ type: 'run', tab: 'shout', running: true, newLog: true });
    expect(regionState(page.getSnapshot(), 'shout')).toBe('running');
  });

  test('a fast feeder run ends in idle', async () => {
    const { page, receive } = await loadedPage();
    page.send({ type: 'ui.start', tab: 'feeder' });
    receive({ type: 'run', tab: 'feeder', running: true, newLog: true });
    receive({ type: 'run', tab: 'feeder', running: false, newLog: false });
    expect(regionState(page.getSnapshot(), 'feeder')).toBe('idle');
  });

  test('tabs do not mix', async () => {
    const { page, native, receive } = await loadedPage();
    page.send({ type: 'ui.start', tab: 'feeder' });
    receive({ type: 'run', tab: 'shout', running: true, newLog: true });
    expect(regionState(page.getSnapshot(), 'feeder')).toBe('starting');
    expect(regionState(page.getSnapshot(), 'shout')).toBe('running');
    expect(native.commands).toEqual([['runFeeder', null]]);
  });
});

test('a title copied is told, as one which could not be', async () => {
  const { page } = await loadedPage();
  page.send({ type: 'ui.copied', title: 'Dummy' });
  expect(page.getSnapshot().context.data?.notice).toEqual({ kind: 'copied', title: 'Dummy' });
  page.send({ type: 'ui.copied', title: null });
  expect(page.getSnapshot().context.data?.notice).toEqual({ kind: 'copied', title: null });
});

describe('menu and panels', () => {
  test('a command closes the menu, and reaches the application', async () => {
    const { page, native } = await loadedPage();
    page.send({ type: 'ui.openMenu' });
    expect(regionState(page.getSnapshot(), 'menu')).toBe('open');
    page.send({ type: 'ui.command', name: 'checkUpdates' });
    expect(regionState(page.getSnapshot(), 'menu')).toBe('closed');
    expect(native.commands).toEqual([['checkUpdates', null]]);
  });

  test('preferences stay open while logging in through the browser', async () => {
    const { page, native } = await loadedPage();
    page.send({ type: 'ui.openPanel', panel: 'preferences' });
    page.send({ type: 'ui.command', name: 'connect', argument: 'https://new.test' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('preferences');
    expect(native.commands).toEqual([['connect', 'https://new.test']]);
  });

  test('the login sheet closes by itself once logged in', async () => {
    const { page, receive } = await loadedPage(nativeState({ canOpenPlatform: false }));
    page.send({ type: 'ui.openPanel', panel: 'login' });
    page.send({ type: 'ui.command', name: 'connect', argument: 'https://new.test' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('login');
    receive({ type: 'settings', settings: nativeState().settings, canOpenPlatform: true });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('closed');
  });

  test('the About panel opens, stays open during a check for updates, and tells its result', async () => {
    const { page, native, receive } = await loadedPage();
    page.send({ type: 'ui.openPanel', panel: 'about' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('about');

    page.send({ type: 'ui.command', name: 'checkUpdates' });
    expect(native.commands).toContainEqual(['checkUpdates', null]);
    receive({ type: 'update', searching: true, result: null });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('about');

    receive({ type: 'update', searching: false, result: { kind: 'upToDate', version: '', error: '' } });
    expect(page.getSnapshot().context.data?.searchingUpdates).toBe(false);
    expect(page.getSnapshot().context.data?.updateResult?.kind).toBe('upToDate');
  });

  test('a panel requested by the application opens once', async () => {
    const { page, receive } = await loadedPage();
    receive({ type: 'panel', panel: 'preferences' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('preferences');
    expect(page.getSnapshot().context.data?.requestedPanel).toBeNull();

    page.send({ type: 'ui.closePanel' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('closed');
  });

  test('the log opens', async () => {
    const { page } = await loadedPage();
    page.send({ type: 'ui.openPanel', panel: 'log' });
    expect(regionState(page.getSnapshot(), 'panel')).toBe('log');
  });
});

describe('library', () => {
  test('a check is asked once, and does not send', async () => {
    const { page, native } = await loadedPage();
    page.send({ type: 'ui.check' });
    page.send({ type: 'ui.check' });
    expect(regionState(page.getSnapshot(), 'feeder')).toBe('starting');
    expect(native.commands).toEqual([['checkLibrary', null]]);
  });

  test('a run done at once is never told', async () => {
    const { page, receive } = await loadedPage();
    page.send({ type: 'ui.check' });
    expect(regionState(page.getSnapshot(), 'progress')).toBe('waiting');
    receive({ type: 'run', tab: 'feeder', running: true, newLog: true });
    receive({ type: 'run', tab: 'feeder', running: false, newLog: false });
    expect(regionState(page.getSnapshot(), 'progress')).toBe('hidden');
  });

  test('a run told stays long enough to be read', async () => {
    const { page, receive } = await loadedPage();
    receive({ type: 'run', tab: 'feeder', running: true, newLog: true });
    await waitFor(page, snapshot => snapshot.matches({ ready: { progress: 'shown' } }));
    receive({ type: 'run', tab: 'feeder', running: false, newLog: false });
    expect(regionState(page.getSnapshot(), 'progress')).toBe('shown');
    await waitFor(page, snapshot => snapshot.matches({ ready: { progress: 'hidden' } }));
  });

  test('the export is only read once wanted, then at each check', async () => {
    let reads = 0;
    const native = { ...fakeNative(), exported: () => Promise.resolve([{ Name: `Read ${++reads}` }]) };
    const { page, receive } = await loadedPage(nativeState(), native);
    const library = { tracks: 1, leftOut: 1, sent: false, checkedAt: 1 };
    receive({ type: 'library', library });
    await Bun.sleep(5);
    expect(reads).toBe(0);

    page.send({ type: 'ui.showExported' });
    await waitFor(page, snapshot => snapshot.context.exported.length > 0);
    // once sent, it is the same
    receive({ type: 'library', library: { ...library, sent: true } });
    await Bun.sleep(5);
    expect(reads).toBe(1);
    receive({ type: 'library', library: { ...library, checkedAt: 2 } });
    await waitFor(page, snapshot => snapshot.context.exported[0]?.Name === 'Read 2');
  });

  test('the export is all there is to show when nothing is left out', async () => {
    const native = fakeNative([], [{ Name: 'Only' }]);
    const { page, receive } = await loadedPage(nativeState(), native);
    receive({ type: 'library', library: { tracks: 1, leftOut: 0, sent: false, checkedAt: 1 } });
    await waitFor(page, snapshot => snapshot.context.exported[0]?.Name === 'Only');
  });

  test('each reading of the library brings its warnings', async () => {
    let report = [{ Name: 'First', Album: '' }];
    const native = { ...fakeNative(), warnings: () => Promise.resolve(report) };
    const { page, receive } = await loadedPage(nativeState(), native);
    expect(page.getSnapshot().context.report).toEqual([]);

    receive({ type: 'library', library: { tracks: 1, leftOut: 1, sent: false, checkedAt: 1 } });
    await waitFor(page, snapshot => snapshot.context.report.length > 0);
    expect(page.getSnapshot().context.report).toEqual(report);

    report = [{ Name: 'Second', Album: '' }];
    receive({ type: 'library', library: { tracks: 1, leftOut: 1, sent: false, checkedAt: 2 } });
    await waitFor(page, snapshot => snapshot.context.report[0]?.Name === 'Second');
    expect(page.getSnapshot().context.data?.library?.tracks).toBe(1);
  });
});
