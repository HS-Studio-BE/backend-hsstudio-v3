import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { type Algorithm, hash, verify } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { user } from '../drizzle/schema';
import type { AuthConfig, ServerConfig } from '../config/configuration';

export interface Session {
  id: number;
  email: string;
  name: string;
}

interface JwtPayload {
  sub: number;
}

// argon2id with the settings the old `argon2` package used, so hashes made
// before still verify. @node-rs/argon2 rather than `argon2`: its Linux build
// runs on older hosting (argon2's needs glibc 2.34, the hosting has less).
// Algorithm is a const enum this build can't read: Argon2id is 2.
const ARGON2 = { algorithm: 2 as Algorithm.Argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 };

// One hash to compare against when the email is unknown, so a wrong email
// takes as long as a wrong password
const DUMMY_HASH = hash('not a password', ARGON2);

export const hashPassword = (password: string) => hash(password, ARGON2);

@Injectable()
export class AuthService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<ServerConfig>,
  ) {}

  /** A token for the account, or 401 whatever was wrong. */
  async signIn(email: string, password: string, remember = false): Promise<{ token: string; user: Session }> {
    const [account] = await this.db.select().from(user).where(eq(user.email, email.trim().toLowerCase()));
    const valid = await verify(account?.password ?? (await DUMMY_HASH), password);
    if (!account || !account.active || !valid) {
      throw new UnauthorizedException('The email and password do not match');
    }
    const { rememberInterval } = this.config.get<AuthConfig>('auth')!.jwt;
    const token = await this.jwt.signAsync(
      { sub: account.id } satisfies JwtPayload,
      remember ? { expiresIn: `${rememberInterval}s` } : undefined,
    );
    return { token, user: { id: account.id, email: account.email, name: account.name } };
  }

  /** The account behind a token, as it is now: null when it's gone or inactive. */
  async session(token: string): Promise<Session | null> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return null;
    }
    const [account] = await this.db
      .select({ id: user.id, email: user.email, name: user.name, active: user.active })
      .from(user)
      .where(eq(user.id, payload.sub));
    if (!account?.active) return null;
    return { id: account.id, email: account.email, name: account.name };
  }
}
