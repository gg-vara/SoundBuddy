// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The page : a view of the state machine's snapshot. Components only read it, and send it events
import { Match, onSettled, Switch } from 'solid-js';
import { animate } from './animations';
import { AboutSheet } from './components/AboutSheet';
import { Header } from './components/Header';
import { Library } from './components/Library';
import { LoginSheet } from './components/LoginSheet';
import { LogSheet } from './components/LogSheet';
import { NowPlaying } from './components/NowPlaying';
import { PreferencesSheet } from './components/PreferencesSheet';
import { Toast } from './components/Toast';
import type { View } from './view';

export function App(props: { view: View }) {
  return (
    <Switch>
      <Match when={props.view.snapshot().matches('failed')}>
        <div class="empty">{props.view.snapshot().context.error}</div>
      </Match>
      <Match when={props.view.data()}>
        <Loaded view={props.view} />
      </Match>
    </Switch>
  );
}

function Loaded(props: { view: View }) {
  let root!: HTMLDivElement;
  onSettled(() => {
    animate(root, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  });

  return (
    <div class="app" ref={root}>
      <Header view={props.view} />
      <main>
        <Library view={props.view} />
      </main>
      <NowPlaying view={props.view} />
      <PreferencesSheet view={props.view} />
      <LoginSheet view={props.view} />
      <LogSheet view={props.view} />
      <AboutSheet view={props.view} />
      <Toast view={props.view} />
    </div>
  );
}
