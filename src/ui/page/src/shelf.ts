// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The tracks left out, as albums on a shelf : pure functions, tested in tests/shelf.test.ts
import type { WarningsReport } from './state';

type Track = WarningsReport[number];

export interface Album {
  title: string; // empty for the tracks without an album
  missing: string[]; // columns blank in at least one track
  tracks: Track[];
}

const missingColumns = (track: Track) => Object.keys(track).filter(column => !track[column]);

// albums with the most tracks first
export function toAlbums(report: WarningsReport): Album[] {
  const albums = new Map<string, Album>();
  for (const track of report) {
    const title = track.Album ?? '';
    const album = albums.get(title) ?? { title, missing: [], tracks: [] };
    album.tracks.push(track);
    for (const column of missingColumns(track)) if (!album.missing.includes(column)) album.missing.push(column);
    albums.set(title, album);
  }
  return [...albums.values()].sort((a, b) => b.tracks.length - a.tracks.length);
}

// column => tracks where it is blank, the most frequent first
export function countMissing(report: WarningsReport): [string, number][] {
  const counts = new Map<string, number>();
  for (const track of report) for (const column of missingColumns(track)) counts.set(column, (counts.get(column) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a);
}

// thicker with more tracks, within what a title needs and what a shelf can take
export function spineWidth(tracks: number): number {
  return Math.min(60, Math.round(16 + 3.4 * Math.sqrt(tracks)));
}
