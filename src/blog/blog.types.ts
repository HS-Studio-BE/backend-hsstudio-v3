/** A text in both languages. */
export interface Localized {
  nl: string;
  en: string;
}

export const LANGS = ['nl', 'en'] as const;
export type Lang = (typeof LANGS)[number];

/*
 * A post's body: a list of blocks, in order.
 * - text, heading, quote: a paragraph, a subheading, a pulled-out line
 * - photos: one photo (or two side by side), by index into the post's photos
 * - artist: the artist card
 * In a story these come in reading order and the page cuts them into rows
 * of three and two. A story can also be laid out by hand, row by row:
 * - row: two or three pieces side by side, each a photo (tall or wide), a
 *   paragraph (with an optional heading) or the artist card
 * - quote: a break over the full width, the rows picking up under it
 * - venue: a break, the venue card
 */
export type Shape = 'tall' | 'wide';

export type Piece =
  | { kind: 'photo'; i: number; shape: Shape }
  | { kind: 'text'; text: Localized; heading?: Localized }
  | { kind: 'artist' };

export type Block =
  | { kind: 'text'; text: Localized }
  | { kind: 'heading'; text: Localized }
  | { kind: 'quote'; text: Localized }
  | { kind: 'photos'; of: number[] }
  | { kind: 'row'; items: Piece[] }
  | { kind: 'venue' }
  | { kind: 'artist' };

export type Body = Block[];
