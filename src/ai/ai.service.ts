import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { APICallError, type LanguageModel, type ModelMessage, type UserContent, generateText, Output } from 'ai';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { and, desc, eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import { z } from 'zod';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { aiStyle, artist, photo, post, venue, type PostType } from '../drizzle/schema';
import type { AiConfig, ServerConfig } from '../config/configuration';
import { StorageService } from '../storage/storage.service';
import { checkBody } from '../blog/body.validate';
import { LANGS, type Block, type Body, type Lang, type Localized, type Piece } from '../blog/blog.types';
import { DEFAULT_STYLES, type WritingStyle } from './ai.style';
import { draftPrompt, translatePrompt } from './ai.prompts';
import { findLinks, readLinks } from './links';

// What a model gets to see of a photo, and of how many
const IMAGE_WIDTH = 768;
const MAX_IMAGES = 12;
// A whole post in two languages takes a while, more so on a free tier
const DRAFT_TIMEOUT_MS = 120_000;
const TRANSLATE_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_TOKENS = 16_000;
// Earlier posts of the same type shown as examples, and how much of each text
const EXAMPLE_POSTS = 3;
const EXAMPLE_TEXT_CHARS = 600;

interface Model {
  name: string;
  model: LanguageModel;
  sees: boolean;
  // Strict JSON schemas trip this model up: plain JSON, repaired and checked here
  loose?: boolean;
  temperature?: number;
  providerOptions: Record<string, Record<string, unknown>>;
}

// Lenient on purpose: a model sometimes leaves one language empty (null)
const localized = z.object({ nl: z.string().nullable(), en: z.string().nullable() });
type Loose = z.infer<typeof localized>;
// One flat block shape (providers handle that better than a union); turned
// into the real blocks afterwards
const draftSchema = z.object({
  title: localized,
  excerpt: localized,
  tags: z.array(z.string()),
  readMin: z.number().int().nullable(),
  date: z.string().nullable().describe('YYYY-MM-DD, only when known'),
  venue: z
    .object({
      existingId: z.number().int().nullable(),
      name: z.string(),
      city: z.string(),
      url: z.string().nullable(),
      type: localized.nullable().describe('e.g. Club, Concert hall'),
      about: localized.nullable(),
    })
    .nullable(),
  artist: z
    .object({
      existingId: z.number().int().nullable(),
      name: z.string(),
      role: z.string().describe('e.g. DJ, Live act'),
      genres: z.array(z.string()),
      about: localized.nullable(),
    })
    .nullable(),
  body: z.array(
    z.object({
      kind: z.enum(['text', 'heading', 'quote', 'photos', 'row', 'venue', 'artist']),
      text: localized.nullable(),
      of: z.array(z.number().int()).nullable().describe('photos: one or two photo indexes'),
      items: z
        .array(
          z.object({
            kind: z.enum(['photo', 'text', 'artist']),
            i: z.number().int().nullable(),
            shape: z.enum(['tall', 'wide']).nullable(),
            heading: localized.nullable(),
            text: localized.nullable(),
          }),
        )
        .nullable()
        .describe('row: two or three pieces'),
    }),
  ),
});
type Draft = z.infer<typeof draftSchema>;

/**
 * The editor's AI helper, set up like mi-media's: Gemini drafts a whole post
 * from the owner's notes, the pages behind their links and the photos; Groq
 * translates a post's texts between Dutch and English. Each model is tried
 * in turn; one key is enough. Both write in the saved writing style.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly config: AiConfig;
  private readonly writers: Model[];
  private readonly translator: Model | null;

  constructor(
    configService: ConfigService<ServerConfig>,
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
  ) {
    this.config = configService.get<AiConfig>('ai')!;
    const google = this.config.geminiApiKey ? createGoogleGenerativeAI({ apiKey: this.config.geminiApiKey }) : null;
    this.writers = google
      ? this.config.writeModels.map((name) => ({
          name,
          model: google(name),
          sees: true,
          providerOptions: { google: { thinkingConfig: { thinkingLevel: 'low' } } },
        }))
      : [];
    this.translator = this.config.groqApiKey
      ? {
          name: this.config.textModel,
          model: createGroq({ apiKey: this.config.groqApiKey })(this.config.textModel),
          sees: false,
          loose: true,
          temperature: 0.4,
          providerOptions: { groq: { ...reasoningOptions(this.config.textModel), structuredOutputs: false } },
        }
      : null;
  }

  /** Translates a post's texts into `to`, in the same order. */
  async translate(to: Lang, texts: string[]): Promise<string[]> {
    this.assertSetUp();
    const wanted = texts.map((text, n) => ({ n, text })).filter(({ text }) => text.trim());
    if (!wanted.length) throw new BadRequestException('Nothing to translate');

    const schema = z.object({ texts: z.array(z.string()) });
    const models = [...(this.translator ? [this.translator] : []), ...this.writers];
    const { texts: translated } = await this.firstAnswer(
      translatePrompt(to, await this.getStyle(to)),
      models.map((model) => [model, [{ role: 'user', content: JSON.stringify(wanted.map(({ text }) => text)) }]]),
      schema,
      TRANSLATE_TIMEOUT_MS,
      (answer) => answer.texts.length === wanted.length,
    );
    const out = [...texts];
    wanted.forEach(({ n }, k) => (out[n] = plain(translated[k])));
    return out;
  }

  /**
   * A whole post drafted from the notes (and the links in them) and the
   * photos, in both languages. Venues and artists already known come back
   * by id, new ones as a suggestion the editor can add.
   */
  async draft(type: PostType, context: string, photoIds: number[]) {
    this.assertSetUp();
    const links = await readLinks(findLinks(context));
    const photos = photoIds.length ? await this.db.select().from(photo).where(inArray(photo.id, photoIds)) : [];
    const ordered = photoIds.map((id) => photos.find((p) => p.id === id)).filter((p) => p != null);
    const [venues, artists, styles, examples] = await Promise.all([
      this.db.select({ id: venue.id, name: venue.name, city: venue.city }).from(venue),
      this.db.select({ id: artist.id, name: artist.name, role: artist.role }).from(artist),
      this.getStyles(),
      this.db
        .select({ title: post.title, excerpt: post.excerpt, tags: post.tags, body: post.body })
        .from(post)
        .where(and(eq(post.type, type), eq(post.status, 'published')))
        .orderBy(desc(post.date), desc(post.id))
        .limit(EXAMPLE_POSTS),
    ]);

    const shapeOf = (p: (typeof ordered)[number]) => (p.width && p.height ? (p.height > p.width ? 'tall (portrait)' : 'wide (landscape)') : 'unknown shape');
    const prompt = [
      `The owner's notes:\n${context.trim() || '(none)'}`,
      ...links.map((l) => (l.text ? `The page at ${l.url}:\n${l.text}` : `The page at ${l.url} couldn't be read (${l.error}).`)),
      ordered.length
        ? `The post's photos (index: shape):\n${ordered.map((p, i) => `${i}: ${shapeOf(p)}`).join('\n')}`
        : 'The post has no photos yet: use no photo pieces or photo blocks.',
      `Known venues (id: name, city):\n${venues.map((v) => `${v.id}: ${v.name}, ${v.city}`).join('\n') || '(none)'}`,
      `Known artists (id: name, role):\n${artists.map((a) => `${a.id}: ${a.name}, ${a.role}`).join('\n') || '(none)'}`,
      ...(examples.length
        ? [
            `The owner's latest published posts of this type, as examples of how such a post is built and written (long texts cut short with "…"). Follow their tone, length and kind of structure; never copy their facts, names or sentences into this post:\n${examples.map((e, i) => `Example ${i + 1}:\n${JSON.stringify(exampleOf(e))}`).join('\n\n')}`,
          ]
        : []),
      'Draft the post.',
    ].join('\n\n');

    const attempts: [Model, ModelMessage[]][] = [];
    if (this.writers.length) {
      const images = await this.loadImages(ordered.slice(0, MAX_IMAGES));
      const content: UserContent = [{ type: 'text', text: prompt }];
      images.forEach((image, i) => {
        if (!image) return;
        content.push({ type: 'text', text: `Photo ${i}:` }, { type: 'image', image, mediaType: 'image/jpeg' });
      });
      for (const writer of this.writers) attempts.push([writer, [{ role: 'user', content }]]);
    }
    if (this.translator) {
      attempts.push([
        this.translator,
        [{ role: 'user', content: `${prompt}\n\nYou can't see the photos this time: say nothing about what's in them.` }],
      ]);
    }

    const draft = await this.firstAnswer(draftPrompt(type, styles), attempts, draftSchema, DRAFT_TIMEOUT_MS, () => true, repairDraft);
    return this.tidy(draft, ordered, venues, artists, links);
  }

  /** Both languages' writing style (the built-in one until saved). */
  async getStyles(): Promise<Record<Lang, WritingStyle & { isDefault: boolean }>> {
    const rows = await this.db.select().from(aiStyle);
    const style = (lang: Lang) => {
      const row = rows.find((r) => r.language === lang);
      return row ? { notes: row.notes, examples: row.examples, isDefault: false } : { ...DEFAULT_STYLES[lang], isDefault: true };
    };
    return { nl: style('nl'), en: style('en') };
  }

  async saveStyle(lang: Lang, { notes, examples }: WritingStyle) {
    const values = { notes: notes.trim(), examples: examples.map((e) => e.trim()).filter(Boolean) };
    await this.db.insert(aiStyle).values({ language: lang, ...values }).onDuplicateKeyUpdate({ set: values });
    return this.getStyles();
  }

  async resetStyle(lang: Lang) {
    await this.db.delete(aiStyle).where(eq(aiStyle.language, lang));
    return this.getStyles();
  }

  private async getStyle(lang: Lang): Promise<WritingStyle> {
    return (await this.getStyles())[lang];
  }

  // The draft as the editor takes it: real blocks, only valid ones
  private tidy(
    draft: Draft,
    photos: (typeof photo.$inferSelect)[],
    venues: { id: number }[],
    artists: { id: number }[],
    links: { url: string; error?: string }[],
  ) {
    const venueId = draft.venue?.existingId != null && venues.some((v) => v.id === draft.venue!.existingId) ? draft.venue.existingId : null;
    const artistId = draft.artist?.existingId != null && artists.some((a) => a.id === draft.artist!.existingId) ? draft.artist.existingId : null;
    const hasVenue = Boolean(draft.venue);
    const hasArtist = Boolean(draft.artist);
    const n = photos.length;
    const text = (l: Loose | null): Localized | null => {
      const v = { nl: plain(l?.nl), en: plain(l?.en) };
      return v.nl || v.en ? v : null;
    };
    // The photo's real shape wins over the model's guess
    const shape = (i: number, guess: 'tall' | 'wide' | null) =>
      photos[i]?.width && photos[i]?.height ? (photos[i].height! > photos[i].width! ? 'tall' : 'wide') : (guess ?? 'wide');
    const okPhoto = (i: number | null): i is number => i != null && Number.isInteger(i) && i >= 0 && i < n;
    let artistUsed = false;

    const body: Body = draft.body.flatMap((b): Block[] => {
      switch (b.kind) {
        case 'text':
        case 'heading':
        case 'quote': {
          const t = text(b.text);
          return t ? [{ kind: b.kind, text: t }] : [];
        }
        case 'photos': {
          const of = (b.of ?? []).filter(okPhoto).slice(0, 2);
          return of.length ? [{ kind: 'photos', of }] : [];
        }
        case 'venue':
          return hasVenue ? [{ kind: 'venue' }] : [];
        case 'artist':
          if (!hasArtist || artistUsed) return [];
          artistUsed = true;
          return [{ kind: 'artist' }];
        case 'row': {
          const pieces = (b.items ?? []).flatMap((item): Piece[] => {
            if (item.kind === 'photo') return okPhoto(item.i) ? [{ kind: 'photo', i: item.i, shape: shape(item.i, item.shape) }] : [];
            if (item.kind === 'artist') {
              if (!hasArtist || artistUsed) return [];
              artistUsed = true;
              return [{ kind: 'artist' }];
            }
            const t = text(item.text);
            const heading = text(item.heading);
            return t ? [{ kind: 'text', text: t, ...(heading ? { heading } : {}) }] : [];
          });
          if (pieces.length >= 2) return [{ kind: 'row', items: pieces.slice(0, 3) }];
          const [only] = pieces;
          if (only?.kind === 'text') return [{ kind: 'text', text: only.text }];
          if (only?.kind === 'photo') return [{ kind: 'photos', of: [only.i] }];
          return [];
        }
      }
    });
    // Whatever the check still finds wrong is left out
    const valid = body.filter((block) => !checkBody([block], { photos: n, venue: hasVenue, artist: hasArtist }).problems.length);

    const date = draft.date && /^\d{4}-\d{2}-\d{2}$/.test(draft.date) && !Number.isNaN(Date.parse(draft.date)) ? draft.date : null;
    const whole = (l: Loose) => ({ nl: plain(l.nl), en: plain(l.en) });
    const place = <T extends { existingId?: number | null; about: Loose | null }>(p: T) => ({
      ...p,
      existingId: undefined,
      about: text(p.about),
      ...('type' in p ? { type: text(p.type as Loose | null) } : {}),
    });
    return {
      title: whole(draft.title),
      excerpt: whole(draft.excerpt),
      tags: [...new Set(draft.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 8),
      readMin: draft.readMin && draft.readMin > 0 && draft.readMin <= 120 ? draft.readMin : null,
      date,
      venueId,
      newVenue: draft.venue && venueId == null ? place(draft.venue) : null,
      artistId,
      newArtist: draft.artist && artistId == null ? place(draft.artist) : null,
      body: valid,
      links: links.map(({ url, error }) => ({ url, read: !error, error: error ?? null })),
    };
  }

  // The photos small enough for the model; null where one can't be read
  private loadImages(photos: (typeof photo.$inferSelect)[]): Promise<(Buffer | null)[]> {
    return Promise.all(
      photos.map(async (p) => {
        try {
          let file: Buffer;
          if (p.storageKey && this.storage.isDisk) file = await readFile(join(this.storage.dir, `${p.storageKey}.webp`));
          else if (p.src.startsWith('asset:')) file = await readFile(join(resolve(this.config.assetsDir), p.src.slice(6)));
          else file = Buffer.from(await (await fetch(p.src, { signal: AbortSignal.timeout(10_000) })).arrayBuffer());
          return await sharp(file).rotate().resize({ width: IMAGE_WIDTH, withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
        } catch (error) {
          this.logger.warn(`Photo ${p.id} not shown to the model: ${describe(error)}`);
          return null;
        }
      }),
    );
  }

  private assertSetUp(): void {
    if (!this.writers.length && !this.translator) {
      throw new ServiceUnavailableException('The AI helper is not set up (GEMINI_API_KEY, GROQ_API_KEY)');
    }
  }

  // Tries each model in turn; the first good answer wins
  private async firstAnswer<T>(
    system: string,
    attempts: [Model, ModelMessage[]][],
    schema: z.ZodType<T>,
    timeout: number,
    accept: (answer: T) => boolean = () => true,
    repair: (raw: unknown) => unknown = (raw) => raw,
  ): Promise<T> {
    let limited = false;
    for (const [model, messages] of attempts) {
      try {
        const settings = {
          model: model.model,
          messages,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          temperature: model.temperature,
          providerOptions: model.providerOptions as never,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(timeout),
        };
        const output = model.loose
          ? schema.parse(
              repair(
                (
                  await generateText({
                    ...settings,
                    system: `${system}

Answer with one JSON object only, matching this JSON schema:
${JSON.stringify(z.toJSONSchema(schema))}`,
                    output: Output.json(),
                  })
                ).output,
              ),
            )
          : (await generateText({ ...settings, system, output: Output.object({ schema }) })).output;
        if (!accept(output)) throw new Error('the answer had the wrong number of texts');
        this.logger.log(`Answered by ${model.name}`);
        return output;
      } catch (error) {
        limited ||= APICallError.isInstance(error) && error.statusCode === 429;
        this.logger.warn(`${model.name} failed: ${describe(error)}`);
      }
    }
    if (limited) {
      throw new HttpException('The AI helper has reached its free limit, try again in a minute', HttpStatus.TOO_MANY_REQUESTS);
    }
    throw new ServiceUnavailableException('The AI helper could not answer, try again in a moment');
  }
}

// Plain hyphens and spaces (models sometimes use non-breaking ones)
const plain = (text: string | null | undefined) =>
  (text ?? '').replace(/[‐‑]/g, '-').replace(/[  ]/g, ' ').trim();

// An earlier post as an example for the model: its texts cut short
function exampleOf(p: { title: Localized; excerpt: Localized; tags: string[]; body: Body }) {
  const cut = (l: Localized) =>
    Object.fromEntries(LANGS.map((lang) => [lang, (l[lang] ?? '').length > EXAMPLE_TEXT_CHARS ? `${l[lang].slice(0, EXAMPLE_TEXT_CHARS)}…` : l[lang]]));
  const piece = (item: Piece) => (item.kind === 'text' ? { ...item, text: cut(item.text) } : item);
  const body = p.body.map((b) => ('text' in b ? { ...b, text: cut(b.text) } : b.kind === 'row' ? { ...b, items: b.items.map(piece) } : b));
  return { title: p.title, excerpt: p.excerpt, tags: p.tags, body };
}

// Small slips a model makes in a draft: a single piece instead of a list,
// a field left out instead of null
function repairDraft(raw: unknown): unknown {
  const d = (raw ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (v == null ? null : Array.isArray(v) ? v : [v]);
  const loc = (v: unknown) =>
    v == null ? null : typeof v === 'string' ? { nl: v, en: v } : { nl: null, en: null, ...(v as object) };
  const fill = <T extends object>(v: unknown, keys: string[]): T | null =>
    v && typeof v === 'object' ? (Object.fromEntries(keys.map((k) => [k, (v as Record<string, unknown>)[k] ?? null])) as T) : null;
  const venueOut = fill<Record<string, unknown>>(d.venue, ['existingId', 'name', 'city', 'url', 'type', 'about']);
  if (venueOut) Object.assign(venueOut, { type: loc(venueOut.type), about: loc(venueOut.about) });
  const artistOut = fill<Record<string, unknown>>(d.artist, ['existingId', 'name', 'role', 'genres', 'about']);
  if (artistOut) Object.assign(artistOut, { genres: list(artistOut.genres) ?? [], about: loc(artistOut.about) });
  return {
    title: loc(d.title) ?? { nl: '', en: '' },
    excerpt: loc(d.excerpt) ?? { nl: '', en: '' },
    tags: list(d.tags) ?? [],
    readMin: typeof d.readMin === 'number' ? Math.round(d.readMin) : null,
    date: typeof d.date === 'string' ? d.date : null,
    venue: venueOut,
    artist: artistOut,
    body: (list(d.body) ?? []).map((b: Record<string, unknown>) => ({
      kind: b?.kind,
      text: loc(b?.text),
      of: list(b?.of),
      items: list(b?.items)?.map((item: Record<string, unknown>) => ({
        kind: item?.kind,
        i: typeof item?.i === 'number' ? item.i : null,
        shape: item?.shape ?? null,
        heading: loc(item?.heading),
        text: loc(item?.text),
      })) ?? null,
    })),
  };
}

export const isLang = (value: string): value is Lang => (LANGS as readonly string[]).includes(value);

// Reasoning models on Groq: keep the thinking short
function reasoningOptions(model: string): Record<string, string> {
  if (model.startsWith('openai/gpt-oss')) return { reasoningEffort: 'low' };
  if (model.startsWith('qwen/')) return { reasoningEffort: 'none' };
  return {};
}

const describe = (error: unknown) =>
  APICallError.isInstance(error) ? `${error.statusCode} ${error.message}` : error instanceof Error ? error.message : String(error);
