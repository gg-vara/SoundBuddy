// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Stand-in for the application, to work on the page in a browser (bun run dev) : plays the workers' messages.
// The address chooses what happens : ?library=perfect, none, huge or fixed (fewer albums at each check), ?fail=reading or sending,
// ?slow, ?loggedout, ?update (ready), ?checked (by an earlier launch)
import type { Native } from '../native';
import type { LibraryStep, LogMessage, NativeEvent, NativeState, Shout, Tab, TracksReport } from '../state';
import { sampleExport, sampleReport } from './sampleLibrary';

const tracks: Shout[] = [
  {
    name: 'Teardrop',
    artist: 'Massive Attack',
    album: 'Mezzanine',
    year: 1998,
    duration: 330,
    playerPositionMS: 42_000,
    playerState: true,
  },
  { name: 'Roads', artist: 'Portishead', album: 'Dummy', year: 1994, duration: 305, playerPositionMS: 0, playerState: true },
  {
    name: 'Unfinished Sympathy',
    artist: 'Massive Attack',
    album: 'Blue Lines',
    year: 1991,
    duration: 308,
    playerPositionMS: 120_000,
    playerState: false,
  },
];

const huge = (): TracksReport =>
  Array.from({ length: 1200 }, (_, index) => ({
    'Track ID': String(index),
    'Track Number': '1',
    Year: index > 1150 ? '' : '2001',
    Name: `Song ${index}`,
    'Album Artist': index > 1150 ? 'Someone' : '',
    Album: `Album ${index}`,
    Genre: 'Pop',
    Artist: 'Someone',
  }));

export function fakeNative(): Native {
  const wanted = new URLSearchParams(location.search);
  const scenario = wanted.get('library');
  const failing = wanted.get('fail') as LibraryStep | null;
  const loggedIn = !wanted.has('loggedout');
  const pace = wanted.has('slow') ? 1800 : 60;
  let checks = 0;
  const report = () => {
    if (scenario === 'perfect') return [];
    if (scenario === 'huge') return [...sampleReport, ...huge()];
    if (scenario === 'fixed') return sampleReport.filter(track => Number(track['Track ID']) > checks * 400);
    return sampleReport;
  };
  const read = (sent: boolean) => ({
    tracks: scenario === 'none' ? 0 : sampleExport.length,
    leftOut: report().length,
    sent,
    checkedAt: Date.now(),
  });

  const send = (event: NativeEvent) => setTimeout(() => window.sb?.receive(event), 0);
  const log = (tab: Tab, text: string, kind: LogMessage['kind'] = 'standard', replaceLast = false) =>
    send({ type: 'log', tab, message: { text, kind, time: Date.now() }, replaceLast });

  const state: NativeState = {
    app: {
      name: 'SoundBuddy',
      version: 'dev',
      platformName: 'SoundVitrine',
      language: navigator.language,
      debug: true,
      system: 'Browser',
      copyright: 'Copyright (C) 2018-2026 Guillaume Vara',
      repositoryUrl: 'https://github.com/gg-vara/SoundBuddy',
      dataFolder: 'C:/Users/dev/AppData/Local/LVNWL/SoundBuddy',
    },
    translations: {},
    sources: [{ id: 'itunes', name: 'iTunes', library: true, listening: true }],
    status: loggedIn ? { text: 'Logged as "dev"', connectivity: 'connected' } : { text: 'Not logged in', connectivity: 'loggedOut' },
    tabs: { shout: { running: false, log: [] }, feeder: { running: false, log: [] } },
    nowPlaying: null,
    settings: {
      platformHostUrl: loggedIn ? 'https://soundvitrine.test' : '',
      platformUsername: loggedIn ? 'dev' : '',
      autoRunShout: false,
      runAtStartup: false,
    },
    canOpenPlatform: loggedIn,
    library: wanted.has('checked') ? { ...read(false), checkedAt: Date.now() - 9 * 86_400_000 } : null,
    libraryRun: { step: null, failedStep: null, failure: '' },
    searchingUpdates: false,
    updateResult: wanted.has('update') ? { kind: 'ready', version: '9.9.9', error: '' } : null,
    login: { waiting: false, url: '', error: '' },
  };

  let shoutTimer: ReturnType<typeof setInterval> | undefined;
  let loginTimer: ReturnType<typeof setTimeout> | undefined;

  return {
    ready: async () => state,
    warnings: async () => report(),
    exported: async () => (scenario === 'none' ? [] : sampleExport),
    command(name, argument) {
      console.info('command', name, argument);
      switch (name) {
        case 'runShouts': {
          send({ type: 'run', tab: 'shout', running: true, newLog: true });
          log('shout', 'Waiting for your music player to launch...');
          let index = 0;
          shoutTimer = setInterval(() => {
            const shout = tracks[index++ % tracks.length];
            send({ type: 'nowPlaying', shout });
            log('shout', `Shouting -> ${shout.name} - ${shout.album} - ${shout.artist}`);
          }, 3000);
          break;
        }
        case 'stopShouts':
          clearInterval(shoutTimer);
          log('shout', 'Stopped watching your music player, ending session.');
          setTimeout(() => send({ type: 'run', tab: 'shout', running: false, newLog: false }), 300);
          break;
        case 'checkLibrary':
        case 'runFeeder': {
          const end = (failedStep: LibraryStep | null) => {
            const failure = failedStep === 'sending' ? 'The connection was lost.' : "Your music player isn't sharing its library yet.";
            send({ type: 'libraryRun', run: { step: null, failedStep, failure: failedStep ? failure : '' } });
            send({ type: 'run', tab: 'feeder', running: false, newLog: false });
          };
          send({ type: 'run', tab: 'feeder', running: true, newLog: true });
          send({ type: 'libraryRun', run: { step: 'reading', failedStep: null, failure: '' } });
          log('feeder', 'Collecting tracks infos...');
          setTimeout(() => {
            if (failing === 'reading') return end('reading');
            checks++;
            send({ type: 'library', library: read(false) });
            if (name === 'checkLibrary') return end(null);
            send({ type: 'libraryRun', run: { step: 'sending', failedStep: null, failure: '' } });
            setTimeout(() => {
              if (failing === 'sending') return end('sending');
              send({ type: 'library', library: read(true) });
              end(null);
            }, 1500);
          }, pace);
          break;
        }
        case 'setAutoRunShout':
          state.settings = { ...state.settings, autoRunShout: argument === true };
          send({ type: 'settings', settings: state.settings, canOpenPlatform: true });
          break;
        case 'setRunAtStartup':
          state.settings = { ...state.settings, runAtStartup: argument === true };
          send({ type: 'settings', settings: state.settings, canOpenPlatform: true });
          break;
        // as if the user logged in, in the browser, after a while
        case 'connect':
          state.settings = { ...state.settings, platformHostUrl: String(argument), platformUsername: '' };
          send({ type: 'settings', settings: state.settings, canOpenPlatform: false });
          send({ type: 'login', login: { waiting: true, url: `${state.settings.platformHostUrl}/api/auth/oauth2/authorize`, error: '' } });
          loginTimer = setTimeout(() => {
            state.settings = { ...state.settings, platformUsername: 'dev' };
            send({ type: 'login', login: { waiting: false, url: '', error: '' } });
            send({ type: 'settings', settings: state.settings, canOpenPlatform: true });
            send({ type: 'status', status: { text: 'Logged as "dev"', connectivity: 'connected' } });
          }, 3000);
          break;
        case 'cancelLogin':
          clearTimeout(loginTimer);
          send({ type: 'login', login: { waiting: false, url: '', error: '' } });
          break;
        case 'disconnect':
          state.settings = { ...state.settings, platformUsername: '' };
          send({ type: 'settings', settings: state.settings, canOpenPlatform: false });
          send({ type: 'status', status: { text: 'Not logged in', connectivity: 'loggedOut' } });
          break;
        case 'checkUpdates':
          send({ type: 'update', searching: true, result: state.updateResult });
          state.updateResult = { kind: 'upToDate', version: '', error: '' };
          setTimeout(() => send({ type: 'update', searching: false, result: state.updateResult }), 600);
          break;
        case 'openPlatform':
        case 'openRepository':
          send({ type: 'opened', target: 'browser', outcome: wanted.has('failopen') ? 'failed' : 'opened' });
          break;
        case 'openDataFolder':
          send({ type: 'opened', target: 'folder', outcome: 'isolated' });
          break;
        default:
          break;
      }
    },
  };
}
