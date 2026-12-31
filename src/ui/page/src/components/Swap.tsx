// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// A text which changes without jumping : the previous one goes up and away while the next arrives
import { createEffect } from 'solid-js';
import { animate, settle } from '../animations';
import { Named } from './Badge';

// "named" : the applications in it as badges
export function Swap(props: { text: string; named?: boolean }) {
  let host!: HTMLSpanElement;
  let current!: HTMLSpanElement;
  let shown: Node[] = []; // copies of what is, for when it leaves

  createEffect(
    () => props.text,
    (text, previous) => {
      const before = shown;
      shown = [...current.cloneNode(true).childNodes];
      // also told again without having changed
      if (!previous || previous === text) return;

      // only the last one leaves, when they follow each other faster than they go
      host.querySelector('.swap-previous')?.remove();
      const leaving = document.createElement('span');
      leaving.className = 'swap-previous';
      leaving.ariaHidden = 'true';
      leaving.append(...before);
      host.append(leaving);

      animate(leaving, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 100, easing: 'ease-in' }).finished.then(
        () => leaving.remove(),
        () => leaving.remove(),
      );
      animate(current, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1 }], { duration: 260, delay: 90, easing: settle });
    },
  );

  return (
    <span class="swap" ref={host}>
      <span ref={current}>{props.named ? <Named text={props.text} /> : props.text}</span>
    </span>
  );
}
