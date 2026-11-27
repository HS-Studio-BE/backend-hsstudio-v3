import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService, type Session } from './auth.service';
import { CurrentUser, Public } from './auth.guard';
import { SignInDto } from './auth.dto';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller('sessions')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  /** POST /api/sessions { email, password, remember? }: { token, user }. */
  @Public()
  @Post()
  @HttpCode(200)
  async signIn(@Body() { email, password, remember }: SignInDto) {
    await wait(Math.random() * this.config.get<number>('auth.maxDelay')!);
    return this.auth.signIn(email, password, remember);
  }

  /** GET /api/sessions/me: who's signed in (401 when nobody). */
  @Get('me')
  me(@CurrentUser() user: Session) {
    return user;
  }
}
