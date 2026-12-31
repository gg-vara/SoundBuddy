// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Preferences : the login, and what starts by itself, applied right away
import { Languages } from 'lucide';
import { createMemo } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Icon } from './Icon';
import { Login, loginStep } from './Login';
import { Sheet } from './Sheet';
import { Toggle } from './Toggle';

export function PreferencesSheet(props: { view: View }) {
  const data = () => loaded(props.view);
  const open = createMemo(() => regionState(props.view.snapshot(), 'panel') === 'preferences');
  // in its own words : "English", "Français"
  const language = createMemo(() => {
    const code = data().app.language;
    const name = new Intl.DisplayNames(code, { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  });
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
      <fieldset>
        <legend>{t('Language')}</legend>
        <p class="language">
          <Icon icon={Languages} />
          {language()}
          <span>{t('Follows the language of your system')}</span>
        </p>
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
