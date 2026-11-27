// CORS_ORIGINS as a JSON list (["https://a.be","https://b.be"]) or, since
// hosting panels often strip the quotes, a plain comma-separated list
// (https://a.be,https://b.be; brackets and quotes are ignored)
export function parseOrigins(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON: a plain list below
  }
  return value
    .replace(/[[\]"']/g, '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const configuration = () => {
  const port = parseInt(process.env.PORT || '3001');
  return {
    env: process.env.NODE_ENV,
    port,
    cors: {
      origins: parseOrigins(process.env.CORS_ORIGINS),
      maxAge: parseInt(process.env.CORS_MAX_AGE || String(3 * 60 * 60)),
    },
    database: {
      url: process.env.DATABASE_URL,
    },
    auth: {
      // A random wait on sign-in, so the response time gives nothing away
      maxDelay: parseInt(process.env.AUTH_MAX_DELAY || '1500'),
      jwt: {
        secret: process.env.AUTH_JWT_SECRET || '',
        // Signed in for 12 hours, or 30 days with "stay signed in"
        expirationInterval: Number(process.env.AUTH_JWT_EXPIRATION_INTERVAL) || 12 * 3600,
        rememberInterval: Number(process.env.AUTH_JWT_REMEMBER_INTERVAL) || 30 * 24 * 3600,
        audience: process.env.AUTH_JWT_AUDIENCE || 'hsstudio.be',
        issuer: process.env.AUTH_JWT_ISSUER || 'hsstudio.be',
      },
    },
    // Uploaded photos: Cloudflare R2 when R2_BUCKET is set, otherwise a folder
    // on this server (UPLOADS_DIR), served under /uploads
    storage: {
      driver: (process.env.R2_BUCKET ? 'r2' : 'disk') as 'r2' | 'disk',
      endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
      bucket: process.env.R2_BUCKET || '',
      // Where the files can be fetched: the bucket's own public address when
      // it has one (R2_PUBLIC_URL), otherwise this API, which hands them out
      // under /photos (from R2, like mi-media's private bucket, see main.ts)
      // or /uploads (from the folder). API_PUBLIC_URL is this API's address.
      publicUrl: (
        process.env.R2_PUBLIC_URL ||
        process.env.UPLOADS_PUBLIC_URL ||
        `${(process.env.API_PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '')}/${process.env.R2_BUCKET ? 'photos' : 'uploads'}`
      ).replace(/\/$/, ''),
      // Whether this API hands out the bucket's files (no public address)
      proxy: Boolean(process.env.R2_BUCKET && !process.env.R2_PUBLIC_URL),
      dir: process.env.UPLOADS_DIR || 'uploads',
    },
    // The AI helper in the editor (free tiers), like mi-media's: Gemini
    // drafts posts (it sees the photos), Groq translates. One key is enough;
    // each model is tried in turn.
    ai: {
      geminiApiKey: process.env.GEMINI_API_KEY || '',
      writeModels: (process.env.AI_WRITE_MODELS || 'gemini-3.5-flash,gemini-3.8-flash')
        .split(',')
        .map((model) => model.trim())
        .filter(Boolean),
      groqApiKey: process.env.GROQ_API_KEY || '',
      textModel: process.env.AI_TEXT_MODEL || 'openai/gpt-oss-120b',
      // The frontend's src/assets, to show the model the seeded photos
      assetsDir: process.env.FRONTEND_ASSETS || '../frontend-hsstudio-v3/src/assets',
    },
  };
};

export default configuration;

export type ServerConfig = ReturnType<typeof configuration>;
export type CorsConfig = ServerConfig['cors'];
export type DatabaseConfig = ServerConfig['database'];
export type AuthConfig = ServerConfig['auth'];
export type StorageConfig = ServerConfig['storage'];
export type AiConfig = ServerConfig['ai'];
