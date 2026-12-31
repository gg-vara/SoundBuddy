// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// All the genres, where the shelf only has room for the main ones : a popover, with what to search them when they are many
import { Check, ChevronDown } from 'lucide';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { t } from '../i18n';
import { genresNamed } from '../shelf';
import { Icon } from './Icon';

// seen at a glance up to there
const searchedFrom = 12;

export function GenrePicker(props: {
  genres: [string, number][];
  chosen: string | null;
  format: (value: number) => string;
  onChoose: (genre: string) => void;
}) {
  const [searched, setSearched] = createSignal('');
  const found = createMemo(() => genresNamed(props.genres, searched()));

  let picker!: HTMLDivElement;
  const choose = (genre: string) => {
    picker.hidePopover();
    props.onChoose(genre);
  };

  // arrows go through the genres, back to the search above them
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const stops = [...picker.querySelectorAll<HTMLElement>('input, button')];
    stops[stops.indexOf(document.activeElement as HTMLElement) + step]?.focus();
  };

  return (
    <>
      <button type="button" class="all-genres" popovertarget="genres" aria-haspopup="dialog">
        {t('All genres')}
        <span class="count">{props.format(props.genres.length)}</span>
        <Icon icon={ChevronDown} />
      </button>
      <div
        id="genres"
        class="menu genres"
        role="dialog"
        aria-label={t('All genres')}
        popover="auto"
        ref={picker}
        onToggle={event => {
          if (event.newState === 'open') picker.querySelector<HTMLElement>('input, button')?.focus();
          else setSearched('');
        }}
        onKeyDown={onKeyDown}
      >
        <Show when={props.genres.length > searchedFrom}>
          <form
            onSubmit={event => {
              event.preventDefault();
              const first = found()[0];
              if (searched().trim() && first) choose(first[0]);
            }}
          >
            <input
              type="search"
              aria-label={t('Search a genre')}
              placeholder={t('Search a genre')}
              value={searched()}
              onInput={event => setSearched(event.currentTarget.value)}
            />
          </form>
        </Show>
        <div class="genre-list">
          <For each={found()} keyed={([genre]) => genre} fallback={<p class="menu-note">{t('No genre by that name')}</p>}>
            {entry => (
              <button type="button" aria-pressed={props.chosen === entry()[0] ? 'true' : 'false'} onClick={() => choose(entry()[0])}>
                <span class="genre-name">{entry()[0]}</span>
                <Show when={props.chosen === entry()[0]}>
                  <Icon icon={Check} />
                </Show>
                <span class="count">{props.format(entry()[1])}</span>
              </button>
            )}
          </For>
        </div>
      </div>
    </>
  );
}
