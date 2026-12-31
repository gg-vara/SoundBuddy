// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Where the music comes from : what each source is good for, and how that goes
import { Disc3, Music, Radio } from 'lucide';
import { createMemo, For, Show } from 'solid-js';
import { t } from '../i18n';
import { regionState } from '../machine';
import { isTrack } from '../state';
import { loaded, type View } from '../view';
import { Icon } from './Icon';

interface Progress {
  text: string;
  state: '' | 'live' | 'failed';
}

export function Sources(props: { view: View }) {
  const data = () => loaded(props.view);

  const library = createMemo<Progress>(() => {
    const { library: read, libraryRun, app } = data();
    if (libraryRun.failedStep === 'reading') return { text: t('Unreadable'), state: 'failed' };
    if (!read) return { text: t('Not checked'), state: '' };
    return { text: new Intl.NumberFormat(app.language).format(read.tracks + read.leftOut), state: '' };
  });

  const listening = createMemo<Progress>(() => {
    if (regionState(props.view.snapshot(), 'shout') !== 'running') return { text: t('Off'), state: '' };
    const { nowPlaying } = data();
    if (!isTrack(nowPlaying)) return { text: t('Waiting'), state: '' };
    return nowPlaying.playerState ? { text: t('Playing'), state: 'live' } : { text: t('Paused'), state: '' };
  });

  return (
    <div class="sources">
      <h2 class="sources-title">{t('Sources')}</h2>
      <ul>
        <For each={data().sources} keyed={source => source.id}>
          {source => (
            <li>
              <span class="source-name">
                <Icon icon={Music} />
                {source().name}
              </span>
              <Show when={source().library}>
                <span class="source-role">
                  <Icon icon={Disc3} />
                  {t('Library')}
                  <span class={['count', library().state]}>{library().text}</span>
                </span>
              </Show>
              <Show when={source().listening}>
                <span class="source-role">
                  <Icon icon={Radio} />
                  {t('Listening')}
                  <span class={['count', listening().state]}>{listening().text}</span>
                </span>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
