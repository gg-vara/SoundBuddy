// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Stand-ins for the application, in the tests
import type { CommandName, Native } from '../src/native';
import type { NativeState, TracksReport } from '../src/state';

export function nativeState(changes: Partial<NativeState> = {}): NativeState {
  return {
    app: {
      name: 'SoundBuddy',
      version: '0.0.0',
      platformName: 'SoundVitrine',
      language: 'en',
      debug: false,
      system: 'Windows (x64)',
      copyright: 'Copyright',
      repositoryUrl: 'https://repository.test',
      dataFolder: 'folder',
    },
    translations: {},
    sources: [{ id: 'itunes', name: 'iTunes', library: true, listening: true }],
    status: { text: 'Not logged in', connectivity: 'loggedOut' },
    tabs: { shout: { running: false, log: [] }, feeder: { running: false, log: [] } },
    nowPlaying: null,
    settings: {
      platformHostUrl: 'https://host.test',
      platformUsername: 'user',
      autoRunShout: false,
      runAtStartup: false,
    },
    canOpenPlatform: true,
    library: null,
    libraryRun: { step: null, failedStep: null, failure: '' },
    searchingUpdates: false,
    updateResult: null,
    login: { waiting: false, url: '', error: '' },
    ...changes,
  };
}

export interface FakeNative extends Native {
  commands: [CommandName, unknown][];
  // answers the "ready" query, once called
  answerReady(state?: NativeState): void;
}

export function fakeNative(report: TracksReport = [], exported: TracksReport = []): FakeNative {
  let answer: ((state: NativeState) => void) | null = null;
  const pendingReady = new Promise<NativeState>(resolve => {
    answer = resolve;
  });

  const commands: [CommandName, unknown][] = [];
  return {
    commands,
    ready: () => pendingReady,
    warnings: () => Promise.resolve(report),
    exported: () => Promise.resolve(exported),
    command: (name, argument = null) => void commands.push([name, argument]),
    answerReady: (state = nativeState()) => answer?.(state),
  };
}
