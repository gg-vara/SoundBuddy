// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// On / off switch, controlled : it shows "checked", and asks for the change through "onChange"
import type { JSX } from '@solidjs/web';
import type { IconNode } from 'lucide';
import { Icon } from './Icon';

export function Toggle(props: { icon: IconNode; checked: boolean; onChange: (checked: boolean) => void; children: JSX.Element }) {
  return (
    <label class="setting switch">
      <Icon icon={props.icon} />
      <span class="setting-text">{props.children}</span>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={event => {
          const wanted = event.currentTarget.checked;
          // stays as the application says, until it confirms
          event.currentTarget.checked = props.checked;
          props.onChange(wanted);
        }}
      />
      <span class="track">
        <span class="thumb" />
      </span>
    </label>
  );
}
