// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The albums with something missing, as record spines : one yellow sticker for each missing detail.
// A spine pulled out shows its tracks; choosing a detail sinks the albums which have it
import { CalendarDays, CalendarPlus, Disc3, Hash, type IconNode, Tag, TriangleAlert, Type, UserRound } from 'lucide';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { type Text, t } from '../i18n';
import { type Album, countMissing, spineWidth, toAlbums } from '../shelf';
import type { WarningsReport } from '../state';
import { Icon } from './Icon';

// beyond, the shelf would be too slow to show, and too long to look through
const maxSpines = 300;
const emptySpines = Array.from({ length: 40 }, (_, index) => index);

// sleeve and lettering
const sleeves = [
  ['#1c3f94', '#fff'],
  ['#170d12', '#fff'],
  ['#8c9aa3', '#170d12'],
  ['#fff', '#170d12'],
  ['#7cc4e8', '#170d12'],
  ['#c8102e', '#fff'],
  ['#5b2a86', '#fff'],
  ['#e8e2d0', '#170d12'],
  ['#0d6b5c', '#fff'],
  ['#f2b8a0', '#170d12'],
  ['#ef6a2f', '#170d12'],
] as const;

// columns of the report, as told to the user
const names: Record<string, Text> = {
  Name: 'title',
  Album: 'album',
  'Album Artist': 'album artist',
  'Track Number': 'track number',
  Year: 'year',
  Genre: 'genre',
  'Date Added': 'date added',
};
const icons: Record<string, IconNode> = {
  Name: Type,
  Album: Disc3,
  'Album Artist': UserRound,
  'Track Number': Hash,
  Year: CalendarDays,
  Genre: Tag,
  'Date Added': CalendarPlus,
};
const nameOf = (column: string) => {
  const name = names[column];
  return name ? t(name) : column;
};
const shownColumns = ['Track Number', 'Name', 'Album Artist', 'Year', 'Genre'];

const spineHeight = (index: number) => 170 + ((index * 37) % 20);
// from the foot of the spine, the first being the lowest
const stickerBottom = (index: number, sticker: number) => 29 + ((index * 29) % 9) + sticker * 11;

export function Shelf(props: { report: WarningsReport; checked: boolean; musicApp: string; language: string }) {
  const albums = createMemo(() => toAlbums(props.report));
  const spines = createMemo(() => albums().slice(0, maxSpines));
  const reasons = createMemo(() => countMissing(props.report));
  const number = createMemo(() => new Intl.NumberFormat(props.language));

  // as the user chose : what a new check no longer has is ignored
  const [chosenReason, setChosenReason] = createSignal<string | null>(null);
  const [chosenTitle, setChosenTitle] = createSignal<string | null>(null);
  const reason = createMemo(() => (reasons().some(([column]) => column === chosenReason()) ? chosenReason() : null));
  const fits = (album: Album) => {
    const wanted = reason();
    return wanted === null || album.missing.includes(wanted);
  };
  const selected = createMemo(() => {
    const candidates = spines().filter(fits);
    return candidates.find(album => album.title === chosenTitle()) ?? candidates[0];
  });

  const titleOf = (album: Album) => album.title || t('No album');
  const summary = (album: Album) => {
    const missing = new Intl.ListFormat(props.language).format(album.missing.map(nameOf));
    return album.tracks.length === 1
      ? t('1 track, missing: %1', missing)
      : t('%1 tracks, missing: %2', number().format(album.tracks.length), missing);
  };

  let shelf!: HTMLDivElement;

  // one stop for the Tab key : arrows go from an album to the next
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const current = selected();
    if (step === 0 || !current) return;
    event.preventDefault();
    const candidates = spines().filter(fits);
    const next = candidates[candidates.indexOf(current) + step];
    if (!next) return;
    setChosenTitle(next.title);
    shelf.querySelector<HTMLElement>(`[data-index="${spines().indexOf(next)}"]`)?.focus();
  };

  return (
    <>
      <div class="wall">
        <div class="reasons">
          <Show when={reasons().length > 0}>
            <span>{t('Missing')}</span>
          </Show>
          <For each={reasons()} keyed={([column]) => column}>
            {entry => (
              <button
                type="button"
                aria-pressed={reason() === entry()[0] ? 'true' : 'false'}
                onClick={() => setChosenReason(reason() === entry()[0] ? null : entry()[0])}
              >
                <Icon icon={icons[entry()[0]] ?? TriangleAlert} />
                {`${nameOf(entry()[0])} ${number().format(entry()[1])}`}
              </button>
            )}
          </For>
        </div>
        <div
          class="shelf"
          role="toolbar"
          aria-label={t('Albums with something missing')}
          ref={shelf}
          onKeyDown={move}
          onWheel={event => {
            shelf.scrollLeft += event.deltaY;
          }}
        >
          <Show when={!props.checked}>
            <For each={emptySpines}>
              {index => (
                <i class="spine empty-spine" style={{ '--width': `${20 + ((index * 7) % 13)}px`, height: `${spineHeight(index)}px` }} />
              )}
            </For>
          </Show>
          <For each={spines()} keyed={album => album.title}>
            {(album, index) => (
              <button
                type="button"
                class={['spine', { sunk: !fits(album()) }]}
                data-index={index()}
                tabindex={album() === selected() ? 0 : -1}
                disabled={!fits(album())}
                aria-pressed={album() === selected() ? 'true' : 'false'}
                aria-label={`${titleOf(album())}, ${summary(album())}`}
                title={titleOf(album())}
                style={{
                  '--width': fits(album()) ? `${spineWidth(album().tracks.length)}px` : '7px',
                  height: `${spineHeight(index())}px`,
                  background: sleeves[index() % sleeves.length]?.[0],
                  color: sleeves[index() % sleeves.length]?.[1],
                }}
                onClick={() => setChosenTitle(album().title)}
              >
                {/* above the stickers, and away once sunk */}
                <span style={{ 'max-height': `${spineHeight(index()) - stickerBottom(index(), album().missing.length) - 12}px` }}>
                  {fits(album()) ? titleOf(album()) : ''}
                </span>
                <For each={album().missing}>{(_, sticker) => <b style={{ bottom: `${stickerBottom(index(), sticker())}px` }} />}</For>
              </button>
            )}
          </For>
          <Show when={albums().length > maxSpines}>
            <span class="more-spines">{t('and %1 smaller ones', number().format(albums().length - maxSpines))}</span>
          </Show>
        </div>
        <div class="board" />
      </div>
      <div class="record">
        <Show
          when={selected()}
          fallback={
            <Show when={!props.checked}>
              <p>{t('%1 must share its library as XML first: Preferences > Advanced.', props.musicApp)}</p>
            </Show>
          }
        >
          {album => (
            <>
              <h2>
                {titleOf(album())}
                <small>{summary(album())}</small>
              </h2>
              <Tracks album={album()} />
            </>
          )}
        </Show>
      </div>
    </>
  );
}

function Tracks(props: { album: Album }) {
  return (
    <div class="tracks">
      <table>
        <thead>
          <tr>
            <For each={shownColumns}>{column => <th>{column === 'Track Number' ? t('No.') : nameOf(column)}</th>}</For>
          </tr>
        </thead>
        <tbody>
          <For each={props.album.tracks}>
            {track => (
              <tr>
                <For each={shownColumns}>
                  {column => (
                    <Show
                      when={track[column]}
                      fallback={
                        <td>
                          <mark>{t('blank')}</mark>
                        </td>
                      }
                    >
                      {value => <td title={value()}>{value()}</td>}
                    </Show>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
