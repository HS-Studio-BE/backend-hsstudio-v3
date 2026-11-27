import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_LINKS = 5;
const MAX_BYTES = 600_000;
const MAX_CHARS = 6_000;
const TIMEOUT_MS = 8_000;

export interface ReadLink {
  url: string;
  text?: string;
  error?: string;
}

/** The web addresses in a text, each once, at most five. */
export function findLinks(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"'()]+/gi) ?? [];
  return [...new Set(found.map((url) => url.replace(/[.,;:!?]+$/, '')))].slice(0, MAX_LINKS);
}

/**
 * The readable text of each page (title, description and body text), so the
 * helper can use what an event page says. Only public http(s) addresses:
 * never this server's own network.
 */
export function readLinks(urls: string[]): Promise<ReadLink[]> {
  return Promise.all(
    urls.map(async (url) => {
      try {
        return { url, text: await readPage(url) };
      } catch (error) {
        return { url, error: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
}

async function readPage(address: string): Promise<string> {
  let url = new URL(address);
  // Redirects followed by hand, so each address is checked
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HSStudioBlogHelper/1.0)',
        Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1',
        'Accept-Language': 'nl,en;q=0.8',
      },
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      url = new URL(response.headers.get('location')!, url);
      continue;
    }
    if (!response.ok) throw new Error(`the page answered ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    if (!/text\/(html|plain)|xhtml/.test(type)) throw new Error(`not a web page (${type || 'unknown type'})`);
    const text = pageText(await readCapped(response));
    if (text.length < 40) throw new Error('nothing readable on the page (it may need a login)');
    return text.slice(0, MAX_CHARS);
  }
  throw new Error('too many redirects');
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('only http and https links');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!addresses.length || addresses.some(isPrivate)) throw new Error('not a public address');
}

function isPrivate(ip: string): boolean {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  void reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks));
}

// Title, description and the text of the page, without its code
function pageText(html: string): string {
  const meta = (name: string) =>
    html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`, 'i'))?.[1];
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const body = html
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|br|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return [title && `Title: ${title}`, meta('og:title') && `Page title: ${meta('og:title')}`, meta('description') && `Description: ${meta('description')}`, meta('og:description') && `Summary: ${meta('og:description')}`, body]
    .filter(Boolean)
    .map((part) => decode(part as string))
    .join('\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
