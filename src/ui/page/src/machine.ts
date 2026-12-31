// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// States of the page : loading, then in parallel the two workers, what shows of a library run, the shelf, the menu and the panels.
// The data shown comes from the application (see state.ts); the regions only follow what the user asked for meanwhile,
// so that a click is not repeated while the application has not answered yet. Tested in tests/machine.test.ts
import { assign, fromPromise, not, type SnapshotFrom, setup, stateIn } from 'xstate';
import type { CommandName, Native } from './native';
import {
  applyEvent,
  fromNativeState,
  type Library,
  type NativeEvent,
  type NativeState,
  type PageData,
  type PanelName,
  type Tab,
  type TracksReport,
} from './state';

export interface PageInput {
  native: Native;
  texts: readonly string[]; // to translate
}

export interface PageContext extends PageInput {
  data: PageData | null; // once loaded
  pending: NativeEvent[]; // received while loading
  report: TracksReport; // last warnings read
  reportOf: Library | null; // the library whose warnings the shelf asked for
  exported: TracksReport; // last export read
  exportedOf: number | null; // when the library was checked, whose export was asked for
  error: string | null; // loading failed
}

export type PageEvent =
  | { type: 'native.event'; event: NativeEvent }
  | { type: 'ui.start'; tab: Tab }
  | { type: 'ui.stop'; tab: Tab }
  | { type: 'ui.check' }
  | { type: 'ui.showExported' }
  | { type: 'ui.copied'; title: string | null }
  | { type: 'ui.command'; name: CommandName; argument?: unknown }
  | { type: 'ui.openMenu' }
  | { type: 'ui.closeMenu' }
  | { type: 'ui.openPanel'; panel: PanelName }
  | { type: 'ui.closePanel' };

export const pageMachine = setup({
  types: {
    context: {} as PageContext,
    events: {} as PageEvent,
    input: {} as PageInput,
  },
  actors: {
    loadState: fromPromise<NativeState, PageInput>(({ input }) => input.native.ready(input.texts)),
    loadWarnings: fromPromise<TracksReport, PageInput>(({ input }) => input.native.warnings()),
    loadExported: fromPromise<TracksReport, PageInput>(({ input }) => input.native.exported()),
  },
  delays: {
    // the application answers a start or a stop right away : past this, the request is considered lost
    answerTimeout: 10_000,
    // a library run done sooner is not told : its result is enough
    progressAfter: 200,
    // once told, long enough to be read
    progressAtLeast: 600,
  },
  guards: {
    isRunning: ({ context }, params: { tab: Tab }) => context.data?.running[params.tab] === true,
    isStopped: ({ context }, params: { tab: Tab }) => context.data?.running[params.tab] === false,
    isTab: ({ event }, params: { tab: Tab }) => (event.type === 'ui.start' || event.type === 'ui.stop') && event.tab === params.tab,
    isPanel: ({ event }, params: { panel: PanelName }) => event.type === 'ui.openPanel' && event.panel === params.panel,
    isShelfOutdated: ({ context }) => context.data !== null && context.data.library !== context.reportOf,
    isExportOutdated: ({ context }) => {
      const checkedAt = context.data?.library?.checkedAt ?? null;
      return checkedAt !== null && checkedAt !== context.exportedOf;
    },
    isNothingLeftOut: ({ context }) => context.data?.library?.leftOut === 0,
    isLoggedIn: ({ context }) => context.data?.canOpenPlatform === true,
    isRequested: ({ context }, params: { panel: PanelName }) => context.data?.requestedPanel === params.panel,
  },
  actions: {
    command: ({ context }, params: { name: CommandName }) => context.native.command(params.name),
    forwardCommand: ({ context, event }) => {
      if (event.type === 'ui.command') context.native.command(event.name, event.argument);
    },
    rememberAsked: assign({
      data: ({ context, event }) =>
        context.data && event.type === 'ui.command' && event.name === 'checkUpdates'
          ? { ...context.data, updatesAsked: true }
          : context.data,
    }),
    tellCopied: assign({
      data: ({ context, event }) =>
        context.data && event.type === 'ui.copied'
          ? { ...context.data, notice: { kind: 'copied' as const, title: event.title } }
          : context.data,
    }),
    bufferEvent: assign({
      pending: ({ context, event }) => (event.type === 'native.event' ? [...context.pending, event.event] : context.pending),
    }),
    applyEvent: assign({
      data: ({ context, event }) => (event.type === 'native.event' && context.data ? applyEvent(context.data, event.event) : context.data),
    }),
    clearRequestedPanel: assign({
      data: ({ context }) => (context.data ? { ...context.data, requestedPanel: null } : null),
    }),
  },
}).createMachine({
  id: 'page',
  context: ({ input }) => ({ ...input, data: null, pending: [], report: [], reportOf: null, exported: [], exportedOf: null, error: null }),
  initial: 'loading',
  states: {
    loading: {
      invoke: {
        src: 'loadState',
        input: ({ context }) => ({ native: context.native, texts: context.texts }),
        onDone: {
          target: 'ready',
          // the events received meanwhile happened after the state was read
          actions: assign({
            data: ({ context, event }) => context.pending.reduce(applyEvent, fromNativeState(event.output)),
            pending: [],
          }),
        },
        onError: {
          target: 'failed',
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
      on: { 'native.event': { actions: 'bufferEvent' } },
    },

    failed: {},

    ready: {
      type: 'parallel',
      on: { 'native.event': { actions: 'applyEvent' }, 'ui.copied': { actions: 'tellCopied' } },
      states: {
        shout: {
          initial: 'idle',
          states: {
            idle: {
              always: { guard: { type: 'isRunning', params: { tab: 'shout' } }, target: 'running' },
              on: {
                'ui.start': {
                  guard: { type: 'isTab', params: { tab: 'shout' } },
                  target: 'starting',
                  actions: { type: 'command', params: { name: 'runShouts' } },
                },
              },
            },
            starting: {
              always: { guard: { type: 'isRunning', params: { tab: 'shout' } }, target: 'running' },
              after: { answerTimeout: 'idle' },
            },
            running: {
              always: { guard: { type: 'isStopped', params: { tab: 'shout' } }, target: 'idle' },
              on: {
                'ui.stop': {
                  guard: { type: 'isTab', params: { tab: 'shout' } },
                  target: 'stopping',
                  actions: { type: 'command', params: { name: 'stopShouts' } },
                },
              },
            },
            stopping: {
              always: { guard: { type: 'isStopped', params: { tab: 'shout' } }, target: 'idle' },
              after: { answerTimeout: 'running' },
            },
          },
        },

        // the feeder stops by itself
        feeder: {
          initial: 'idle',
          states: {
            idle: {
              id: 'feederIdle',
              always: { guard: { type: 'isRunning', params: { tab: 'feeder' } }, target: 'running' },
              on: {
                'ui.start': {
                  guard: { type: 'isTab', params: { tab: 'feeder' } },
                  target: 'starting',
                  actions: { type: 'command', params: { name: 'runFeeder' } },
                },
                'ui.check': { target: 'starting', actions: { type: 'command', params: { name: 'checkLibrary' } } },
              },
            },
            starting: {
              always: { guard: { type: 'isRunning', params: { tab: 'feeder' } }, target: 'running' },
              after: { answerTimeout: 'idle' },
            },
            running: {
              always: { guard: { type: 'isStopped', params: { tab: 'feeder' } }, target: 'idle' },
            },
          },
        },

        // what the page shows of a library run : never a flash
        progress: {
          initial: 'hidden',
          states: {
            hidden: { always: { guard: not(stateIn('#feederIdle')), target: 'waiting' } },
            waiting: { always: { guard: stateIn('#feederIdle'), target: 'hidden' }, after: { progressAfter: 'shown' } },
            shown: { after: { progressAtLeast: 'ending' } },
            ending: { always: { guard: stateIn('#feederIdle'), target: 'hidden' } },
          },
        },

        // the tracks left out are read again each time the library is
        shelf: {
          initial: 'shown',
          states: {
            shown: { always: { guard: 'isShelfOutdated', target: 'loading' } },
            loading: {
              entry: assign({ reportOf: ({ context }) => context.data?.library ?? null }),
              invoke: {
                src: 'loadWarnings',
                input: ({ context }) => ({ native: context.native, texts: context.texts }),
                onDone: { target: 'shown', actions: assign({ report: ({ event }) => event.output }) },
                onError: 'shown',
              },
            },
          },
        },

        // the tracks exported are most of the library : only read once wanted, or when there is nothing else to show
        exported: {
          initial: 'unwanted',
          states: {
            unwanted: { always: { guard: 'isNothingLeftOut', target: 'shown' }, on: { 'ui.showExported': 'shown' } },
            shown: { always: { guard: 'isExportOutdated', target: 'loading' } },
            loading: {
              entry: assign({ exportedOf: ({ context }) => context.data?.library?.checkedAt ?? null }),
              invoke: {
                src: 'loadExported',
                input: ({ context }) => ({ native: context.native, texts: context.texts }),
                onDone: { target: 'shown', actions: assign({ exported: ({ event }) => event.output }) },
                onError: 'shown',
              },
            },
          },
        },

        // a popover, opened and closed by the page (clicks beside it, Escape) : commands close it, as they come from its items or elsewhere
        menu: {
          initial: 'closed',
          on: {
            'ui.command': { target: '.closed', actions: ['rememberAsked', 'forwardCommand'] },
            'ui.openPanel': '.closed',
            'ui.closeMenu': '.closed',
          },
          states: {
            closed: { on: { 'ui.openMenu': 'open' } },
            open: {},
          },
        },

        // one at a time, opened by the user or by the application (tray menu)
        panel: {
          initial: 'closed',
          always: [
            {
              guard: { type: 'isRequested', params: { panel: 'preferences' } },
              target: '.preferences',
              actions: 'clearRequestedPanel',
            },
            {
              guard: { type: 'isRequested', params: { panel: 'about' } },
              target: '.about',
              actions: 'clearRequestedPanel',
            },
          ],
          on: {
            'ui.openPanel': [
              { guard: { type: 'isPanel', params: { panel: 'preferences' } }, target: '.preferences' },
              { guard: { type: 'isPanel', params: { panel: 'login' } }, target: '.login' },
              { guard: { type: 'isPanel', params: { panel: 'about' } }, target: '.about' },
              { guard: { type: 'isPanel', params: { panel: 'log' } }, target: '.log' },
            ],
            'ui.closePanel': '.closed',
          },
          states: {
            closed: {},
            about: {},
            log: {},
            // logging in was all it was for : back to what comes next
            login: { always: { guard: 'isLoggedIn', target: 'closed' } },
            preferences: {},
          },
        },
      },
    },
  },
});

export type PageSnapshot = SnapshotFrom<typeof pageMachine>;

export type WorkerState = 'idle' | 'starting' | 'running' | 'stopping';

// state of a region of "ready", or null while not ready
export function regionState(snapshot: PageSnapshot, region: 'shout' | 'feeder'): WorkerState | null;
export function regionState(snapshot: PageSnapshot, region: 'progress'): 'hidden' | 'waiting' | 'shown' | 'ending' | null;
export function regionState(snapshot: PageSnapshot, region: 'menu'): 'closed' | 'open' | null;
export function regionState(snapshot: PageSnapshot, region: 'panel'): 'closed' | PanelName | null;
export function regionState(snapshot: PageSnapshot, region: 'shout' | 'feeder' | 'progress' | 'menu' | 'panel'): string | null {
  const { value } = snapshot;
  if (typeof value !== 'object' || !('ready' in value)) return null;
  const regionValue = (value.ready as Record<string, unknown>)[region];
  return typeof regionValue === 'string' ? regionValue : Object.keys(regionValue as object)[0];
}
