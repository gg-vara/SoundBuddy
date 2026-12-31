// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What the application tells the page (src/app/Controller.cpp), and the data the page shows : pure functions, tested in tests/

export type Tab = 'shout' | 'feeder';
export type MessageKind = 'standard' | 'warning' | 'issue';
export type Connectivity = 'loggedOut' | 'refused' | 'unreachable' | 'checking' | 'connected';
export type PanelName = 'preferences' | 'login' | 'about' | 'log';

export interface LogMessage {
  text: string;
  kind: MessageKind;
  time: number; // milliseconds since the epoch
}

export interface Status {
  text: string;
  connectivity: Connectivity;
}

// what the music app plays : only "date" when nothing is playing
export interface Shout {
  date?: string;
  name?: string;
  album?: string;
  artist?: string;
  genre?: string;
  duration?: number; // seconds
  playerPositionMS?: number;
  playerState?: boolean; // playing
  year?: number;
  md5?: string; // of the audio file, identifying the track for the platform
}

export interface Settings {
  platformHostUrl: string;
  platformUsername: string; // who logged in through the browser
  autoRunShout: boolean;
  runAtStartup: boolean;
}

// logging in through the browser : waiting for it, or why it did not work
export interface Login {
  waiting: boolean;
  url: string; // where the browser was sent, once known
  error: string;
}

export interface AppInfo {
  name: string;
  version: string;
  platformName: string;
  language: string;
  debug: boolean;
  system: string;
  copyright: string;
  repositoryUrl: string;
  dataFolder: string;
}

// where music comes from, and what for
export interface Source {
  id: string;
  name: string;
  library: boolean; // its library is sent to the platform
  listening: boolean; // what it plays is shared
}

// how the latest check for updates ended
export interface UpdateResult {
  kind: 'ready' | 'upToDate' | 'notInstalled' | 'failed';
  version: string;
  error: string;
}

// tracks of the latest library export, or those left out of it : column => value, empty when missing
export type TracksReport = Record<string, string>[];

// the music library, as last read
export interface Library {
  tracks: number; // ready for the platform : those of the export
  leftOut: number; // missing metadata : those of the warnings report
  sent: boolean; // the platform has it
  checkedAt: number; // milliseconds since the epoch, maybe before this launch
}

export type LibraryStep = 'reading' | 'sending';

// what the application is doing with the library, or how it failed
export interface LibraryRun {
  step: LibraryStep | null; // in progress
  failedStep: LibraryStep | null; // of the last run
  failure: string;
}

// the whole state, answering the "ready" query
export interface NativeState {
  app: AppInfo;
  translations: Record<string, string>;
  sources: Source[];
  status: Status;
  tabs: Record<Tab, { running: boolean; log: LogMessage[] }>;
  nowPlaying: Shout | null;
  settings: Settings;
  canOpenPlatform: boolean;
  library: Library | null; // once read
  libraryRun: LibraryRun;
  searchingUpdates: boolean;
  updateResult: UpdateResult | null;
  login: Login;
}

// state changes, through sb.receive()
export type NativeEvent =
  | { type: 'status'; status: Status }
  | { type: 'log'; tab: Tab; message: LogMessage; replaceLast: boolean }
  | { type: 'run'; tab: Tab; running: boolean; newLog: boolean }
  | { type: 'nowPlaying'; shout: Shout | null }
  | { type: 'settings'; settings: Settings; canOpenPlatform: boolean }
  | { type: 'library'; library: Library }
  | { type: 'libraryRun'; run: LibraryRun }
  | { type: 'update'; searching: boolean; result: UpdateResult | null }
  | { type: 'panel'; panel: PanelName }
  | { type: 'login'; login: Login }
  | ({ type: 'opened' } & Opened);

// something opened outside of the application. Isolated : nothing is, on purpose
export interface Opened {
  target: 'browser' | 'folder';
  outcome: 'opened' | 'failed' | 'isolated';
}

// what a click did, when nothing else on the page shows it
export type Notice =
  | ({ kind: 'opened' } & Opened)
  | { kind: 'unchanged' }
  | { kind: 'sameFailure' }
  | { kind: 'copied'; title: string | null };

// as many messages as a tab keeps, as the application
export const maxLogEntries = 100;

export interface PageData {
  app: AppInfo;
  translations: Record<string, string>;
  sources: Source[];
  status: Status;
  logs: Record<Tab, LogMessage[]>;
  running: Record<Tab, boolean>;
  nowPlaying: Shout | null;
  settings: Settings;
  canOpenPlatform: boolean;
  library: Library | null;
  libraryRun: LibraryRun;
  searchingUpdates: boolean;
  updateResult: UpdateResult | null;
  login: Login;
  requestedPanel: PanelName | null; // by the application, until opened
  notice: Notice | null; // the last one
  beforeRun: { library: Library | null; run: LibraryRun } | null; // as the library run in progress found them
  updatesAsked: boolean; // by the user : the application also looks for them by itself
}

export function fromNativeState(state: NativeState): PageData {
  return {
    app: state.app,
    translations: state.translations,
    sources: state.sources,
    status: state.status,
    logs: { shout: state.tabs.shout.log, feeder: state.tabs.feeder.log },
    running: { shout: state.tabs.shout.running, feeder: state.tabs.feeder.running },
    nowPlaying: state.nowPlaying,
    settings: state.settings,
    canOpenPlatform: state.canOpenPlatform,
    library: state.library,
    libraryRun: state.libraryRun,
    searchingUpdates: state.searchingUpdates,
    updateResult: state.updateResult,
    login: state.login,
    requestedPanel: null,
    notice: null,
    beforeRun: null,
    updatesAsked: false,
  };
}

// "log" with "message" appended, or replacing the last message
export function appendLog(log: LogMessage[], message: LogMessage, replaceLast: boolean): LogMessage[] {
  if (replaceLast && log.length > 0) return [...log.slice(0, -1), message];
  return [...log, message].slice(-maxLogEntries);
}

// the login is checked again every now and then : meanwhile, the last answer stands rather than blinking
function nextStatus(current: Status, next: Status): Status {
  const answered = current.connectivity === 'connected' || current.connectivity === 'unreachable';
  return next.connectivity === 'checking' && answered ? current : next;
}

// the same as before the run : the page looks as if nothing had been done
function noticeOfRun({ library, beforeRun }: PageData, run: LibraryRun): Notice | null {
  if (!beforeRun) return null;
  const { library: before, run: runBefore } = beforeRun;
  if (run.failedStep) {
    return run.failedStep === runBefore.failedStep && run.failure === runBefore.failure ? { kind: 'sameFailure' } : null;
  }
  if (runBefore.failedStep || !library || !before) return null;
  const isSame = library.tracks === before.tracks && library.leftOut === before.leftOut && library.sent === before.sent;
  return isSame ? { kind: 'unchanged' } : null;
}

function applyLibraryRun(data: PageData, run: LibraryRun): PageData {
  const next = { ...data, libraryRun: run };
  if (run.step !== null) {
    return data.libraryRun.step === null ? { ...next, beforeRun: { library: data.library, run: data.libraryRun } } : next;
  }
  return { ...next, beforeRun: null, notice: noticeOfRun(data, run) ?? data.notice };
}

function applyUpdate(data: PageData, searching: boolean, result: UpdateResult | null): PageData {
  const next = { ...data, searchingUpdates: searching, updateResult: result };
  if (searching) return next;
  const before = data.updateResult;
  const isSame = before?.kind === result?.kind && before?.version === result?.version && before?.error === result?.error;
  const notice: Notice = { kind: result?.kind === 'failed' ? 'sameFailure' : 'unchanged' };
  return { ...next, updatesAsked: false, notice: data.updatesAsked && before && isSame ? notice : data.notice };
}

export function applyEvent(data: PageData, event: NativeEvent): PageData {
  switch (event.type) {
    case 'status':
      return { ...data, status: nextStatus(data.status, event.status) };
    case 'log':
      return { ...data, logs: { ...data.logs, [event.tab]: appendLog(data.logs[event.tab], event.message, event.replaceLast) } };
    case 'run':
      return {
        ...data,
        running: { ...data.running, [event.tab]: event.running },
        logs: event.newLog ? { ...data.logs, [event.tab]: [] } : data.logs,
      };
    case 'nowPlaying':
      return { ...data, nowPlaying: event.shout };
    case 'login':
      return { ...data, login: event.login };
    case 'settings':
      return { ...data, settings: event.settings, canOpenPlatform: event.canOpenPlatform };
    case 'libraryRun':
      return applyLibraryRun(data, event.run);
    case 'library':
      return { ...data, library: event.library };
    case 'update':
      return applyUpdate(data, event.searching, event.result);
    case 'panel':
      return { ...data, requestedPanel: event.panel };
    case 'opened':
      return { ...data, notice: { kind: 'opened', target: event.target, outcome: event.outcome } };
  }
}

// name of the source used for this
export const sourceFor = (data: PageData, role: 'library' | 'listening') => data.sources.find(source => source[role])?.name ?? '';

// a track is playing, or paused
export function isTrack(shout: Shout | null): shout is Shout & { name: string } {
  return !!shout?.name;
}

// seconds into the track, "elapsed" milliseconds after the shout while playing. Null without a track or its duration
export function trackTime(shout: Shout | null, elapsed: number): { position: number; duration: number } | null {
  if (!isTrack(shout) || !shout.duration) return null;
  const position = ((shout.playerPositionMS ?? 0) + (shout.playerState ? elapsed : 0)) / 1000;
  return { position: Math.min(shout.duration, Math.max(0, position)), duration: shout.duration };
}

// position in the track, from 0 to 1
export function trackProgress(shout: Shout | null, elapsed: number): number {
  const time = trackTime(shout, elapsed);
  return time ? time.position / time.duration : 0;
}

// as players write it : 0:48, 12:05, 1:02:03
export function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${twoDigits(minutes)}:${twoDigits(rest)}` : `${minutes}:${twoDigits(rest)}`;
}
