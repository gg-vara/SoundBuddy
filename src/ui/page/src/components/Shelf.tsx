// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The albums as record spines, on two faces : those with something missing, one yellow sticker for each missing detail,
// and those which are ready, the last added first. A spine pulled out shows its tracks; choosing a detail, or a genre,
// leaves the albums which have it. Before a check, the shelves are full of blank sleeves
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  CloudCheck,
  Copy,
  Disc3,
  Hash,
  type IconNode,
  ListMusic,
  Star,
  Tag,
  TriangleAlert,
  Type,
  UserRound,
  Wrench,
  X,
} from 'lucide';
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from 'solid-js';
import { animate, settle } from '../animations';
import { copyText } from '../clipboard';
import { type Text, t } from '../i18n';
import {
  type Album,
  addedAt,
  albumAt,
  albumNamed,
  countGenres,
  countMissing,
  genreOf,
  isNewSince,
  lastAddedFirst,
  type Shelved,
  spineWidth,
  toAlbums,
  withLeaving,
  yearsOf,
} from '../shelf';
import type { Library, TracksReport } from '../state';
import { Named } from './Badge';
import { GenrePicker } from './GenrePicker';
import { Icon } from './Icon';

// at once : more would be too slow to show
const spinesByBatch = 300;
// the others are in a list of their own (see GenrePicker.tsx)
const mainGenres = 4;
// enough for a wide window
const plainSleeves = Array.from({ length: 110 }, (_, index) => index);
// for an album to go, as in style.css
const leavingMs = 320;
// between two letters of the same word
const typingMs = 700;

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
  Artist: 'artist',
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
// among the genres, which are never written so
const lately = '+';
const latelyMs = 30 * 86_400_000;

// a label of its own, rather than within a sentence
const asLabel = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const nameOf = (column: string) => {
  const name = names[column];
  return name ? t(name) : column;
};
type Face = 'incomplete' | 'ready';
// the export does not tell the artist of each track, only of the album
const shownColumns: Record<Face, string[]> = {
  incomplete: ['Track Number', 'Name', 'Artist', 'Album Artist', 'Year', 'Genre'],
  ready: ['Track Number', 'Name', 'Year', 'Genre'],
};

const titleOf = (album: Album) => album.title || t('No album');

// an album keeps its looks from a check to the next, wherever it stands
const looksOf = (key: string) => {
  let hash = 7;
  for (const letter of key) hash = (hash * 31 + (letter.codePointAt(0) ?? 0)) % 1_000_003;
  return hash;
};
const spineHeight = (looks: number) => 178 + (looks % 9);
// from the foot of the spine, the first being the lowest
const stickerBottom = (looks: number, sticker: number) => 29 + (looks % 7) + sticker * 11;

export function Shelf(props: {
  report: TracksReport;
  exported: TracksReport;
  library: Library | null;
  working: boolean;
  outdated: boolean;
  language: string;
  source: string; // of the library, where it is fixed
  onShowExported: () => void;
  onCopied: (title: string | null) => void; // null when it could not be
}) {
  // what is to be done first, unless there is nothing to do
  const [chosenFace, setChosenFace] = createSignal<Face>('incomplete');
  const hasBothFaces = createMemo(() => (props.library?.leftOut ?? 0) > 0 && (props.library?.tracks ?? 0) > 0);
  const face = createMemo<Face>(() => {
    if (hasBothFaces()) return chosenFace();
    return props.library?.leftOut === 0 ? 'ready' : 'incomplete';
  });
  const isReady = () => face() === 'ready';

  const report = createMemo(() => {
    if (!props.library) return [];
    return isReady() ? props.exported : props.report;
  });
  // the albums are known a little after their count
  const kind = createMemo(() => (report().length > 0 ? 'albums' : 'unchecked'));
  const albums = createMemo(() => (isReady() ? lastAddedFirst(toAlbums(report())) : toAlbums(report())));
  // told apart only when most of the library is older
  const added = createMemo(() => {
    const since = new Date((props.library?.checkedAt ?? 0) - latelyMs).toISOString();
    const recent = isReady() ? albums().filter(album => isNewSince(album, since)) : [];
    return new Map((recent.length <= albums().length / 2 ? recent : []).map(album => [album.key, album.tracks.length]));
  });
  const genres = createMemo(() => (isReady() ? countGenres(report()) : []));
  const number = createMemo(() => new Intl.NumberFormat(props.language));

  // as the user chose : what a new check no longer has is ignored
  const [chosenReason, setChosenReason] = createSignal<string | null>(null);
  const reasons = createMemo<[string, number][]>(() => {
    if (!isReady()) return countMissing(report());
    const tracks = [...added().values()].reduce((sum, count) => sum + count, 0);
    // the one chosen among all of them joins the main ones
    const shown = genres().filter(([genre], index) => index < mainGenres || genre === chosenReason());
    return [...(tracks > 0 ? [[lately, tracks] as [string, number]] : []), ...shown];
  });
  const [chosenKey, setChosenKey] = createSignal<string | null>(null);
  const [limit, setLimit] = createSignal(spinesByBatch);
  const reason = createMemo(() => (reasons().some(([column]) => column === chosenReason()) ? chosenReason() : null));
  const fits = (album: Album) => {
    const wanted = reason();
    if (wanted === null) return true;
    if (wanted === lately) return added().has(album.key);
    return isReady() ? album.tracks.some(track => genreOf(track) === wanted) : album.missing.includes(wanted);
  };

  // chosen among all of them, then as many as can be shown
  const matching = createMemo(() => albums().filter(fits));
  const standing = createMemo(() => matching().slice(0, limit()));
  const placed = createMemo(() => {
    const shown = new Set(standing().map(album => album.key));
    return albums().filter((album, index) => index < limit() || shown.has(album.key));
  });
  const selected = createMemo(() => standing().find(album => album.key === chosenKey()) ?? standing()[0]);

  // those which are gone leave the shelf before being removed
  const [swept, sweep] = createSignal(0);
  const shelved = createMemo<{ placed: Album[]; spines: Shelved[] }>(previous => {
    swept();
    const next = placed();
    return { placed: next, spines: withLeaving(!previous || previous.placed === next ? next : previous.placed, next) };
  });
  createEffect(shelved, ({ spines }) => {
    if (!spines.some(spine => spine.leaving)) return;
    const timer = setTimeout(() => sweep(count => count + 1), leavingMs);
    return () => clearTimeout(timer);
  });

  const dateOf = (time: number | string) => new Intl.DateTimeFormat(props.language, { dateStyle: 'medium' }).format(new Date(time));
  const tracksOf = (album: Album) => (album.tracks.length === 1 ? t('1 track') : t('%1 tracks', number().format(album.tracks.length)));
  const summary = (album: Album) => {
    if (album.missing.length === 0) return [album.artist, tracksOf(album), added().has(album.key) && t('New')].filter(Boolean).join(', ');
    const missing = new Intl.ListFormat(props.language).format(album.missing.map(nameOf));
    return album.tracks.length === 1
      ? t('1 track, missing: %1', missing)
      : t('%1 tracks, missing: %2', number().format(album.tracks.length), missing);
  };

  const factsOf = (album: Album): Fact[] => {
    const facts: Fact[] = [
      { icon: UserRound, text: album.artist },
      { icon: ListMusic, text: tracksOf(album) },
    ];
    if (album.missing.length > 0) return facts;
    const date = addedAt(album);
    return [
      ...facts,
      { icon: CalendarDays, text: yearsOf(album.tracks) },
      { icon: CalendarPlus, text: date && t('Added on %1', dateOf(date)) },
    ];
  };

  const tally = (): Fact[] => {
    if (kind() !== 'albums') return [{ icon: Clock, text: checked() }];
    const all = number().format(albums().length);
    const single = albums().length === 1 ? t('1 album') : t('%1 albums', all);
    const facts: Fact[] = [{ icon: Disc3, text: reason() ? t('%1 of %2 albums', number().format(matching().length), all) : single }];
    if (isReady() && !reason()) {
      const artists = new Set(albums().map(album => album.artist)).size;
      facts.push({ icon: UserRound, text: artists === 1 ? t('1 artist') : t('%1 artists', number().format(artists)) });
      facts.push({ icon: CalendarDays, text: yearsOf(report()) });
    }
    // when it was goes without saying, unless it is from another time
    if (!isToday() || props.outdated) facts.push({ icon: Clock, text: checked() });
    return facts;
  };
  const isToday = () => new Date(props.library?.checkedAt ?? 0).toDateString() === new Date().toDateString();
  const checked = () => {
    if (!props.library) return '';
    const at = new Date(props.library.checkedAt);
    return isToday()
      ? t('Checked at %1', new Intl.DateTimeFormat(props.language, { timeStyle: 'short' }).format(at))
      : t('Checked on %1', dateOf(props.library.checkedAt));
  };

  let shelf!: HTMLDivElement;

  // whether there is more on each side
  const [edges, setEdges] = createSignal({ left: false, right: false }, { equals: (a, b) => a.left === b.left && a.right === b.right });
  const lookAround = () => {
    // the browser would scroll up to the foot of the spines, which stands below the edge
    shelf.scrollTop = 0;
    setEdges({ left: shelf.scrollLeft > 2, right: shelf.scrollLeft + shelf.clientWidth < shelf.scrollWidth - 2 });
  };
  const turn = (direction: 1 | -1) => shelf.scrollBy({ left: direction * shelf.clientWidth * 0.8, behavior: 'smooth' });

  onSettled(() => {
    // moves along the shelf; at its ends, the page scrolls as usual
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const before = shelf.scrollLeft;
      shelf.scrollLeft += event.deltaY;
      if (shelf.scrollLeft !== before) event.preventDefault();
    };
    shelf.addEventListener('wheel', onWheel, { passive: false });
    const observer = new ResizeObserver(lookAround);
    observer.observe(shelf);
    return () => {
      shelf.removeEventListener('wheel', onWheel);
      observer.disconnect();
    };
  });
  createEffect(shelved, lookAround);

  const chooseFace = (chosen: Face) => {
    if (chosen === face()) return;
    if (chosen === 'ready') props.onShowExported();
    setChosenFace(chosen);
    setChosenReason(null);
    setChosenKey(null);
    setLimit(spinesByBatch);
    shelf.scrollTo({ left: 0 });
  };
  const chooseReason = (column: string) => {
    setChosenReason(reason() === column ? null : column);
    setLimit(spinesByBatch);
    shelf.scrollTo({ left: 0, behavior: 'smooth' });
  };

  // one stop for the Tab key : arrows, Home, End, Page Up and Page Down move along the shelf, letters go to a title
  let typed = '';
  let typedAt = 0;
  const onKeyDown = (event: KeyboardEvent) => {
    const current = selected();
    if (!current || event.ctrlKey || event.altKey || event.metaKey) return;

    let next = albumAt(standing(), current, event.key);
    if (!next && event.key.length === 1) {
      if (event.timeStamp - typedAt > typingMs) typed = '';
      // a space alone presses the button
      if (event.key === ' ' && typed === '') return;
      typed += event.key;
      typedAt = event.timeStamp;
      event.preventDefault();
      next = albumNamed(standing(), current, typed);
    }
    if (!next) return;
    event.preventDefault();
    setChosenKey(next.key);

    const at = shelved().spines.findIndex(spine => spine.album === next);
    const spine = shelf.querySelectorAll<HTMLElement>('.spine')[at];
    if (!spine) return;
    spine.focus({ preventScroll: true });
    const margin = 60;
    const left = Math.min(shelf.scrollLeft, spine.offsetLeft - margin);
    shelf.scrollLeft = Math.max(left, spine.offsetLeft + spine.offsetWidth + margin - shelf.clientWidth);
  };

  // sent : a line drawn along the board, once
  let groove!: HTMLElement;
  const sent = createMemo(() => props.library?.sent === true);
  createEffect(
    sent,
    isSent => {
      if (!isSent) return;
      animate(
        groove,
        [
          { opacity: 1, transform: 'scaleX(0)' },
          { opacity: 1, transform: 'scaleX(1)', offset: 0.55 },
          { opacity: 0, transform: 'scaleX(1)' },
        ],
        { duration: 1100, easing: settle },
      );
    },
    { defer: true },
  );

  // another album, or the first ones
  let record!: HTMLDivElement;
  const selectedKey = createMemo(() => selected()?.key);
  createEffect(
    selectedKey,
    () => {
      const tracks = record.querySelector('.tracks');
      if (tracks) tracks.scrollTop = 0;
      animate(record, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1 }], { duration: 220, easing: settle });
    },
    { defer: true },
  );

  return (
    <>
      <div class="wall" data-kind={kind()}>
        <Show when={props.library}>
          {library => (
            <div class="faces">
              <Show when={hasBothFaces()}>
                <FaceButton
                  icon={Wrench}
                  label={t('To fix')}
                  count={number().format(library().leftOut)}
                  shown={!isReady()}
                  onShow={() => chooseFace('incomplete')}
                />
                <FaceButton
                  icon={library().sent ? CloudCheck : CircleCheck}
                  label={library().sent ? t('Online') : t('Ready')}
                  count={number().format(library().tracks)}
                  shown={isReady()}
                  onShow={() => chooseFace('ready')}
                />
              </Show>
              <span class="tally" title={checked()}>
                <Facts facts={tally()} />
              </span>
            </div>
          )}
        </Show>
        <section class="reasons" aria-label={isReady() ? t('Genres') : t('Missing')}>
          <For each={reasons()} keyed={([column]) => column}>
            {entry => (
              <button
                type="button"
                class={{ first: entry()[0] === lately }}
                aria-pressed={reason() === entry()[0] ? 'true' : 'false'}
                onClick={() => chooseReason(entry()[0])}
              >
                <Show when={!isReady() || entry()[0] === lately}>
                  <Icon icon={isReady() ? Star : (icons[entry()[0]] ?? TriangleAlert)} />
                </Show>
                {entry()[0] === lately ? t('Added lately') : isReady() ? entry()[0] : asLabel(nameOf(entry()[0]))}
                {/* to leave it : over the count, for the row to stay as it is */}
                <span class={['count', { clears: reason() === entry()[0] }]}>
                  <span class="count-face">{number().format(entry()[1])}</span>
                  <span class="count-face clear">
                    <Icon icon={X} />
                  </span>
                </span>
              </button>
            )}
          </For>
          <Show when={genres().length > mainGenres}>
            <GenrePicker genres={genres()} chosen={reason()} format={value => number().format(value)} onChoose={chooseReason} />
          </Show>
        </section>
        <div class={['first-shelf', { working: props.working }]}>
          <div class="shelf-box">
            <PlainRow offset={0} />
            <div
              class="shelf"
              role="toolbar"
              aria-label={isReady() ? t('Albums ready to be sent') : t('Albums with something missing')}
              ref={shelf}
              onKeyDown={onKeyDown}
              onFocusIn={lookAround}
              onScroll={lookAround}
              onTransitionEnd={lookAround}
            >
              <For each={shelved().spines} keyed={({ album }) => album.key}>
                {(spine, index) => (
                  <Spine
                    spine={spine()}
                    // those leaving do not keep the others waiting
                    order={
                      shelved()
                        .spines.slice(0, index())
                        .filter(({ leaving }) => !leaving).length
                    }
                    fits={fits(spine().album)}
                    isNew={added().has(spine().album.key)}
                    pulled={spine().album.key === selected()?.key}
                    label={`${titleOf(spine().album)}, ${summary(spine().album)}`}
                    onPull={() => setChosenKey(spine().album.key)}
                  />
                )}
              </For>
              <Show when={matching().length > limit()}>
                <button type="button" class="link more-spines" onClick={() => setLimit(count => count + spinesByBatch)}>
                  {t('Show %1 more', number().format(Math.min(spinesByBatch, matching().length - limit())))}
                </button>
              </Show>
            </div>
            {/* for the mouse : the keyboard has its arrows */}
            <button
              type="button"
              class={['turn', 'left', { hidden: !edges().left }]}
              tabindex={-1}
              title={t('Earlier albums')}
              onClick={() => turn(-1)}
            >
              <Icon icon={ChevronLeft} />
            </button>
            <button
              type="button"
              class={['turn', 'right', { hidden: !edges().right }]}
              tabindex={-1}
              title={t('Next albums')}
              onClick={() => turn(1)}
            >
              <Icon icon={ChevronRight} />
            </button>
          </div>
          <div class="board">
            <i class="groove" ref={groove} />
          </div>
          <i class="pulled-mark" />
        </div>
        <div class="second-shelf">
          <div>
            <div class="shelf-box">
              <PlainRow offset={5} />
            </div>
            <div class="board" />
          </div>
        </div>
      </div>
      <div class="record" ref={record}>
        <Show when={selected()}>
          {album => (
            <>
              <div class="record-title">
                <h2>
                  <Icon icon={Disc3} />
                  {titleOf(album())}
                </h2>
                <Show when={!isReady() && album().title}>
                  <CopyTitle title={album().title} source={props.source} onCopied={props.onCopied} />
                </Show>
                <Show when={added().has(album().key)}>
                  <span class="new-badge">
                    <Icon icon={Star} />
                    {t('New')}
                  </span>
                </Show>
                <Facts facts={factsOf(album())} />
                <Show when={album().missing.length > 0}>
                  <span class="missing">
                    <For each={countMissing(album().tracks)} keyed={([column]) => column}>
                      {entry => (
                        <mark>
                          <Icon icon={icons[entry()[0]] ?? TriangleAlert} />
                          {t('No %1', nameOf(entry()[0]))}
                          {/* all of them, unless told otherwise */}
                          <Show when={entry()[1] < album().tracks.length}>
                            <span class="count" title={entry()[1] === 1 ? t('1 track') : t('%1 tracks', number().format(entry()[1]))}>
                              {number().format(entry()[1])}
                            </span>
                          </Show>
                        </mark>
                      )}
                    </For>
                  </span>
                </Show>
              </div>
              <Tracks album={album()} columns={shownColumns[face()]} />
            </>
          )}
        </Show>
      </div>
    </>
  );
}

interface Fact {
  icon: IconNode;
  text: string; // empty when not known
}

function Facts(props: { facts: Fact[] }) {
  return (
    <span class="facts">
      <For each={props.facts.filter(fact => fact.text)} keyed={fact => fact.icon}>
        {fact => (
          <span>
            <Icon icon={fact().icon} />
            {fact().text}
          </span>
        )}
      </For>
    </span>
  );
}

function FaceButton(props: { icon: IconNode; label: string; count: string; shown: boolean; onShow: () => void }) {
  return (
    <button type="button" aria-pressed={props.shown ? 'true' : 'false'} onClick={() => props.onShow()}>
      <Icon icon={props.icon} />
      {props.label}
      <span class="count">{props.count}</span>
    </button>
  );
}

function Spine(props: {
  spine: Shelved;
  order: number;
  fits: boolean;
  isNew: boolean;
  pulled: boolean;
  label: string;
  onPull: () => void;
}) {
  const album = () => props.spine.album;
  const looks = createMemo(() => looksOf(album().key));
  const sleeve = () => sleeves[looks() % sleeves.length] ?? sleeves[0];

  // rises behind the board, one after the other
  let spine!: HTMLButtonElement;
  onSettled(() => {
    const order = Math.min(
      untrack(() => props.order),
      28,
    );
    animate(spine, [{ transform: 'translateY(105%)', offset: 0 }], { duration: 460, delay: order * 14, easing: settle });
  });

  return (
    <button
      type="button"
      class={['spine', { sunk: !props.fits || props.spine.leaving }]}
      tabindex={props.pulled ? 0 : -1}
      disabled={!props.fits || props.spine.leaving}
      aria-pressed={props.pulled && !props.spine.leaving ? 'true' : 'false'}
      aria-label={props.label}
      title={titleOf(album())}
      style={{
        '--width': `${spineWidth(album().tracks.length)}px`,
        '--height': `${spineHeight(looks())}px`,
        '--stickers': `${stickerBottom(looks(), album().missing.length) + (props.isNew ? 32 : 10)}px`,
        '--sleeve': sleeve()[0],
        '--lettering': sleeve()[1],
      }}
      onClick={() => props.onPull()}
      ref={spine}
    >
      {/* above the stickers */}
      <span class="spine-title">{titleOf(album())}</span>
      <For each={album().missing}>{(_, sticker) => <b style={{ bottom: `${stickerBottom(looks(), sticker())}px` }} />}</For>
      <Show when={props.isNew}>
        <span class="new-sticker">
          <Icon icon={Star} />
        </span>
      </Show>
    </button>
  );
}

// sleeves without a title, only to be looked at
function PlainRow(props: { offset: number }) {
  return (
    <div class="plain-row" aria-hidden="true">
      <For each={plainSleeves}>
        {index => {
          const looks = looksOf(`${index} ${untrack(() => props.offset)}`);
          return (
            <i
              style={{
                '--order': String(Math.min(index, 60)),
                '--width': `${24 + (looks % 17)}px`,
                '--height': `${spineHeight(looks)}px`,
                '--sleeve': (sleeves[(looks * 7) % sleeves.length] ?? sleeves[0])[0],
              }}
            />
          );
        }}
      </For>
    </div>
  );
}

// to look for it in the music app
// what is missing is fixed in the source : its search takes the title
function CopyTitle(props: { title: string; source: string; onCopied: (title: string | null) => void }) {
  const [copied, setCopied] = createSignal(false);
  createEffect(copied, isCopied => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  });

  return (
    <button
      type="button"
      class={['link', 'copy', { copied: copied() }]}
      title={t('Copy the album title')}
      onClick={async () => {
        const { title } = props;
        const isCopied = await copyText(title).catch(() => false);
        setCopied(isCopied);
        props.onCopied(isCopied ? title : null);
      }}
    >
      {/* its words stay, and so does its width : the rest is told by a toast */}
      <Icon icon={copied() ? Check : Copy} />
      <span class="if-room">
        <Named text={t('Copy to look it up in %1', props.source)} />
      </span>
    </button>
  );
}

function Tracks(props: { album: Album; columns: string[] }) {
  return (
    <div class="tracks">
      <table>
        <thead>
          <tr>
            <For each={props.columns}>{column => <th>{column === 'Track Number' ? t('No.') : asLabel(nameOf(column))}</th>}</For>
          </tr>
        </thead>
        <tbody>
          <For each={props.album.tracks}>
            {track => (
              <tr>
                <For each={props.columns}>
                  {column => (
                    <Show
                      when={track[column]}
                      fallback={<td>{/* it is not needed */ column === 'Artist' ? '' : <span class="blank">{t('Blank')}</span>}</td>}
                    >
                      {value => <td title={value()}>{column === 'Genre' ? genreOf(track) : value()}</td>}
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
