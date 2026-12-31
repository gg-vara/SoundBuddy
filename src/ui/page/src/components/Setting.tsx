// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// A line of a sheet : what it is about, more about it below, and what can be done on the right
import type { JSX } from '@solidjs/web';
import type { IconNode } from 'lucide';
import { Show } from 'solid-js';
import { Named } from './Badge';
import { Icon } from './Icon';

export function Setting(props: { icon: IconNode; title: string; hint?: string; failed?: boolean; children?: JSX.Element }) {
  return (
    <div class="setting">
      <Icon icon={props.icon} />
      <div class="setting-text" role="status">
        <span>{props.title}</span>
        <Show when={props.hint}>
          <span class={['hint', { failed: props.failed }]}>
            <Named text={props.hint ?? ''} />
          </span>
        </Show>
      </div>
      {props.children}
    </div>
  );
}
