// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Preferences : the login, and what starts by itself, applied right away
import { Languages, MonitorPlay, Moon, Radio, Sun } from 'lucide';
import { createMemo, createSignal, onSettled } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Named } from './Badge';
import { Login, loginStep } from './Login';
import { Setting } from './Setting';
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
  // the style sheet follows it by itself
  const darkTheme = matchMedia('(prefers-color-scheme: dark)');
  const [isDark, setIsDark] = createSignal(darkTheme.matches);
  onSettled(() => {
    const onChange = () => setIsDark(darkTheme.matches);
    darkTheme.addEventListener('change', onChange);
    return () => darkTheme.removeEventListener('change', onChange);
  });
  const close = () => props.view.send({ type: 'ui.closePanel' });

  return (
    <Sheet open={open()} title={t('Preferences')} content={loginStep(props.view)} onClose={close}>
      <fieldset>
        <legend>
          <Named text={t('%1 connectivity', data().app.platformName)} />
        </legend>
        <Login view={props.view} open={open()} />
      </fieldset>
      <fieldset>
        <legend>{t('Automation')}</legend>
        <Toggle
          icon={MonitorPlay}
          checked={data().settings.runAtStartup}
          onChange={checked => props.view.send({ type: 'ui.command', name: 'setRunAtStartup', argument: checked })}
        >
          <span>
            <Named text={t('Launch %1 at system boot', data().app.name)} />
          </span>
        </Toggle>
        <Toggle
          icon={Radio}
          checked={data().settings.autoRunShout}
          onChange={checked => props.view.send({ type: 'ui.command', name: 'setAutoRunShout', argument: checked })}
        >
          {t('Start sharing what I play at app launch')}
        </Toggle>
      </fieldset>
      <fieldset>
        <legend>{t('Display')}</legend>
        <Setting
          icon={isDark() ? Moon : Sun}
          title={isDark() ? t('Dark theme') : t('Light theme')}
          hint={t('Follows the theme of your system')}
        />
        <Setting icon={Languages} title={language()} hint={t('Follows the language of your system')} />
      </fieldset>
    </Sheet>
  );
}
