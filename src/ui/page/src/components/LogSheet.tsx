// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// What the workers said
import { createMemo } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { loaded, type View } from '../view';
import { Log } from './Log';
import { Sheet } from './Sheet';

export function LogSheet(props: { view: View }) {
  const data = () => loaded(props.view);
  const open = createMemo(() => regionState(props.view.snapshot(), 'panel') === 'log');

  return (
    <Sheet open={open()} wide onClose={() => props.view.send({ type: 'ui.closePanel' })}>
      <h2>{t('Library')}</h2>
      <Log messages={data().logs.feeder} language={data().app.language} />
      <h2>{t('What I play')}</h2>
      <Log messages={data().logs.shout} language={data().app.language} />
      <div class="actions">
        <button type="button" class="button primary" autofocus onClick={() => props.view.send({ type: 'ui.closePanel' })}>
          {t('Close')}
        </button>
      </div>
    </Sheet>
  );
}
