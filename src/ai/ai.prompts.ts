import type { Lang } from '../blog/blog.types';
import type { PostType } from '../drizzle/schema';
import { stylePrompt, type WritingStyle } from './ai.style';

const ABOUT = `HS Studio is the studio of Hendrik Senechal, a photographer and videographer in Belgium (Flanders) who shoots events and nightlife, and also does design and web. The blog on its website has three kinds of post: journal entries, stories about a night or event (photos and text mixed in a collage), and albums (a series of photos with a line or two). Posts are written in Dutch (as written in Flanders) and English.`;

const FACTS = `Facts (these always win over the style):
- Use only facts from the owner's notes, the pages behind the links and what the photos visibly show: names, artists, venues, dates, line-ups. Never invent a name, place, date, sponsor or quote.
- Where something isn't known, write around it instead of guessing. Leave a field empty (null) rather than make it up.
- Describe photos only by what they show; don't claim who is in them unless the notes say so.
- The studio's home base says nothing about where an event was; take the place from the notes or links only.`;

const SHAPES: Record<PostType, string> = {
  journal: `A journal entry: mostly text. Body: "text" paragraphs, a "heading" now and then, at most one "quote" (a line from the entry itself), and "photos" blocks of one or two photos where they fit. 4 to 10 blocks.`,
  story: `A story about the night, in reading order: the page lays the blocks out by itself, in rows of three and two. Photo 0 is already the big opening photo next to the title: don't use it in the body. Body: short "text" paragraphs (2 to 4 sentences, a "heading" before one or two of them), "photos" blocks of ONE photo each (by index), at most two "quote" blocks (a line from the story itself), the "venue" card once when there's a venue and the "artist" card once when there's an artist. Use every other photo exactly once, spread between the paragraphs: one to three photos between two texts, never all photos in one place. Start with a paragraph.`,
  photo: `An album: the photos speak. Body: one or two short "text" blocks (one to three sentences each), nothing else.`,
};

/** System prompt for drafting a whole post from notes, links and photos. */
export function draftPrompt(type: PostType, styles: Record<Lang, WritingStyle>): string {
  return `${ABOUT}

You draft one blog post for the owner, who will check and edit it. Write it in both languages: Dutch and English say the same thing, each written the way a native speaker would, neither a word-for-word translation of the other.

The post is a ${type === 'photo' ? 'album' : type}. ${SHAPES[type]}

The fields:
- title: short and concrete, as the owner's own titles (e.g. "Pat B in Ambiorix"). No clickbait.
- excerpt: one or two sentences for the card on the blog overview.
- tags: 2 to 5 lowercase tags (genre, kind of event, city).
- readMin: the reading time in minutes, from the length of the text.
- date: the date of the event as YYYY-MM-DD, only when the notes or links say it.
- venue: the venue, when known. If it's one of the known venues, give its id as existingId; otherwise null with its name, city and what you know.
- artist: the main artist the post is about, when there clearly is one. Same with existingId.
- body: the blocks in order. Text goes in text/heading/quote; photos by their index in the list you're given. Fill only the fields a block's kind uses and set the rest to null.

${stylePrompt('nl', styles.nl)}

${stylePrompt('en', styles.en)}

${FACTS}`;
}

/** System prompt for translating a post's texts into `to`. */
export function translatePrompt(to: Lang, style: WritingStyle): string {
  const [from, into] = to === 'en' ? ['Dutch (Flanders)', 'English'] : ['English', 'Dutch (as written in Flanders)'];
  return `${ABOUT}

You translate the texts of one blog post from ${from} into ${into}. You get them as a numbered JSON list; give back the translations as a list in the same order, one for each, the same length.

- Keep the meaning and every fact. Names of people, artists, venues, events and brands stay as they are.
- Write it the way a native speaker would, not word for word, in the owner's voice below.
- Keep the length and the line breaks of each text roughly the same; a title stays a title, a heading a heading.
- An empty text stays empty.

${stylePrompt(to, style)}`;
}
