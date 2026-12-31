// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Logging in on the way to sending : closed by the state machine once done, back to the button to send
import { createMemo } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Login, loginStep } from './Login';
import { Sheet } from './Sheet';

export function LoginSheet(props: { view: View }) {
  const open = createMemo(() => regionState(props.view.snapshot(), 'panel') === 'login');
  const close = () => props.view.send({ type: 'ui.closePanel' });

  return (
    <Sheet
      open={open()}
      title={t('Where is your %1?', loaded(props.view).app.platformName)}
      content={loginStep(props.view)}
      onClose={close}
    >
      <Login
        view={props.view}
        open={open()}
        aside={
          <button type="button" class="button" onClick={close}>
            {t('Close')}
          </button>
        }
      />
    </Sheet>
  );
}
