// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Preferences : the login, and what starts by itself, applied right away
import { createMemo } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Login, loginStep } from './Login';
import { Sheet } from './Sheet';
import { Toggle } from './Toggle';

export function PreferencesSheet(props: { view: View }) {
  const data = () => loaded(props.view);
  const open = createMemo(() => regionState(props.view.snapshot(), 'panel') === 'preferences');
  const close = () => props.view.send({ type: 'ui.closePanel' });

  return (
    <Sheet open={open()} title={t('Preferences')} content={loginStep(props.view)} onClose={close}>
      <fieldset>
        <legend>{t('%1 connectivity', data().app.platformName)}</legend>
        <Login view={props.view} open={open()} />
      </fieldset>
      <fieldset>
        <legend>{t('Automation')}</legend>
        <Toggle
          checked={data().settings.runAtStartup}
          onChange={checked => props.view.send({ type: 'ui.command', name: 'setRunAtStartup', argument: checked })}
        >
          {t('Launch %1 at system boot', data().app.name)}
        </Toggle>
        <Toggle
          checked={data().settings.autoRunShout}
          onChange={checked => props.view.send({ type: 'ui.command', name: 'setAutoRunShout', argument: checked })}
        >
          {t('Start sharing what I play at app launch')}
        </Toggle>
      </fieldset>
      <div class="actions">
        {/* has the focus at first once logged in, the address being locked : never the button to disconnect */}
        <button type="button" class="button" autofocus onClick={close}>
          {t('Close')}
        </button>
      </div>
    </Sheet>
  );
}
