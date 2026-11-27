import type { Block, Body, Localized, Piece } from './blog.types';

/**
 * Checks a post's body before it's saved and rebuilds it with only the known
 * fields. Photos must point at one of the post's photos, the artist card and
 * the venue break need the post to have one. Returns the problems, if any.
 */
export function checkBody(
  input: unknown,
  post: { photos: number; venue: boolean; artist: boolean },
): { body: Body; problems: string[] } {
  const problems: string[] = [];
  const body: Body = [];
  if (!Array.isArray(input)) return { body, problems: ['body: should be a list of blocks'] };

  const text = (value: unknown, where: string, required = true): Localized | undefined => {
    const v = value as Partial<Localized> | undefined;
    if (v == null && !required) return undefined;
    if (!v || typeof v !== 'object' || typeof v.nl !== 'string' || typeof v.en !== 'string') {
      problems.push(`${where}: should be { nl, en }`);
      return undefined;
    }
    if (!v.nl.trim() && !v.en.trim()) problems.push(`${where}: is empty`);
    return { nl: v.nl, en: v.en };
  };
  const photo = (value: unknown, where: string): number => {
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= post.photos) {
      problems.push(`${where}: no photo ${String(value)} (the post has ${post.photos}, counted from 0)`);
    }
    return value as number;
  };

  input.forEach((raw: Record<string, unknown>, n) => {
    const at = `body[${n}]`;
    if (!raw || typeof raw !== 'object') return problems.push(`${at}: not a block`);
    switch (raw.kind) {
      case 'text':
      case 'heading':
      case 'quote': {
        body.push({ kind: raw.kind, text: text(raw.text, `${at}.text`)! } as Block);
        break;
      }
      case 'photos': {
        const of = Array.isArray(raw.of) ? raw.of : [];
        if (of.length < 1 || of.length > 2) problems.push(`${at}.of: one or two photos`);
        body.push({ kind: 'photos', of: of.map((i, j) => photo(i, `${at}.of[${j}]`)) });
        break;
      }
      case 'venue': {
        if (!post.venue) problems.push(`${at}: a venue break, but the post has no venue`);
        body.push({ kind: 'venue' });
        break;
      }
      case 'artist': {
        if (!post.artist) problems.push(`${at}: an artist card, but the post has no artist`);
        body.push({ kind: 'artist' });
        break;
      }
      case 'row': {
        const items = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]) : [];
        if (items.length < 2 || items.length > 3) problems.push(`${at}.items: two or three pieces in a row`);
        const pieces: Piece[] = items.map((item, j) => {
          const where = `${at}.items[${j}]`;
          switch (item?.kind) {
            case 'photo':
              if (item.shape !== 'tall' && item.shape !== 'wide') problems.push(`${where}.shape: tall or wide`);
              return { kind: 'photo', i: photo(item.i, `${where}.i`), shape: item.shape as 'tall' | 'wide' };
            case 'text': {
              const heading = text(item.heading, `${where}.heading`, false);
              return { kind: 'text', text: text(item.text, `${where}.text`)!, ...(heading ? { heading } : {}) };
            }
            case 'artist':
              if (!post.artist) problems.push(`${where}: an artist card, but the post has no artist`);
              return { kind: 'artist' };
            default:
              problems.push(`${where}.kind: photo, text or artist`);
              return { kind: 'artist' };
          }
        });
        body.push({ kind: 'row', items: pieces });
        break;
      }
      default:
        problems.push(`${at}.kind: text, heading, quote, photos, row, venue or artist`);
    }
  });
  return { body, problems };
}
