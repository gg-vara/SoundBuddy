// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The name of an application, always looking the same : on its own, or within a text
import { Music, Store } from 'lucide';
import { createMemo, For, Show } from 'solid-js';
import appIcon from '../../../../../resources/icons/svg/app.svg?inline';
import { type Name, type NameKind, names, splitNames } from '../names';
import { Icon } from './Icon';

export function Badge(props: { kind: NameKind; name: string; title?: string }) {
  return (
    <span class="name-badge" title={props.title}>
      <Show when={props.kind !== 'app'} fallback={<img src={appIcon} alt="" />}>
        <Icon icon={props.kind === 'platform' ? Store : Music} />
      </Show>
      {props.name}
    </span>
  );
}

// a text with the names in it as badges. Not for titles nor buttons : they are read at once, or pressed
export function Named(props: { text: string }) {
  const parts = createMemo(() => splitNames(props.text, names()));
  return (
    <For each={parts()} keyed={false}>
      {part => {
        const name = (): Name | null => {
          const value = part();
          return typeof value === 'string' ? null : value;
        };
        return (
          <Show when={name()} fallback={<span class="words">{part() as string}</span>}>
            {found => <Badge kind={found().kind} name={found().text} />}
          </Show>
        );
      }}
    </For>
  );
}
