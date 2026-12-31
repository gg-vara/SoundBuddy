// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { JSX } from '@solidjs/web';
// Logging in through the browser, on the platform's own pages : where it is, waiting for the browser, then who is logged in
import { LogIn, LogOut, X } from 'lucide';
import { createEffect, createMemo, createSignal, Match, Switch, untrack } from 'solid-js';
import { animate, settle } from '../animations';
import { t } from '../i18n';
import { loaded, type View } from '../view';
import { Icon } from './Icon';

export type LoginStep = 'address' | 'browser' | 'done';

export function loginStep(view: View): LoginStep {
  const { canOpenPlatform, login } = loaded(view);
  if (canOpenPlatform) return 'done';
  return login.waiting ? 'browser' : 'address';
}

// "open" : whether the sheet it is in is. "aside" stands beside the button to go on
export function Login(props: { view: View; open: boolean; aside?: JSX.Element }) {
  const data = () => loaded(props.view);
  const step = createMemo(() => loginStep(props.view));
  const connect = () => props.view.send({ type: 'ui.command', name: 'connect', argument: host().trim() });
  const cancel = () => props.view.send({ type: 'ui.command', name: 'cancelLogin' });

  // a draft, from the current settings on each opening. What went wrong is told once
  const [host, setHost] = createSignal('');
  createEffect(
    () => props.open,
    (isOpen, wasOpen) => {
      const { login, settings } = untrack(data);
      if (isOpen) setHost(settings.platformHostUrl);
      else if (wasOpen && login.error) cancel();
    },
  );

  let current!: HTMLDivElement;
  createEffect(
    step,
    () => {
      // what had the focus is gone, or can no longer be typed in
      const focused = document.activeElement;
      const isLost = focused === null || focused === document.body || focused.matches(':disabled');
      if (untrack(() => props.open) && isLost) current.querySelector('button')?.focus();
      animate(current, [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1 }], { duration: 260, easing: settle });
    },
    { defer: true },
  );

  return (
    <form
      autocomplete="off"
      onSubmit={event => {
        event.preventDefault();
        if (step() === 'address' && host().trim() !== '') connect();
      }}
    >
      <label class="field">
        <span>{t('Address')}</span>
        <input
          type="url"
          placeholder="https://soundvitrine.example.com"
          spellcheck="false"
          autofocus
          disabled={step() !== 'address'}
          value={host()}
          onInput={event => setHost(event.currentTarget.value)}
        />
      </label>
      <div class="login-step" ref={current}>
        <Switch>
          <Match when={step() === 'done'}>
            <div class="update-row">
              <span role="status">{t('Logged in as "%1".', data().settings.platformUsername)}</span>
              <button type="button" class="button" onClick={() => props.view.send({ type: 'ui.command', name: 'disconnect' })}>
                <Icon icon={LogOut} />
                {t('Disconnect')}
              </button>
            </div>
          </Match>
          <Match when={step() === 'browser'}>
            <div class="update-row">
              <span class="spinner" />
              <span role="status">{t('Finish logging in, in the browser.')}</span>
              <button type="button" class="button" onClick={connect}>
                {t('Open the browser again')}
              </button>
              <button type="button" class="icon-button" title={t('Cancel')} onClick={cancel}>
                <Icon icon={X} />
              </button>
            </div>
          </Match>
          <Match when={step() === 'address'}>
            <p class={{ failed: data().login.error !== '' }} role="status">
              {data().login.error || t('You log in there, then come back here to send.')}
            </p>
            <div class="actions">
              {props.aside}
              <button type="submit" class="button primary" disabled={host().trim() === ''}>
                <Icon icon={LogIn} />
                {t('Continue in the browser')}
              </button>
            </div>
          </Match>
        </Switch>
      </div>
    </form>
  );
}
