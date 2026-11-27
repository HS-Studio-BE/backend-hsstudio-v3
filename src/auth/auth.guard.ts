import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService, type Session } from './auth.service';

const IS_PUBLIC = 'isPublic';
/** Open to everyone; every other route needs a signed-in account. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The signed-in account (in a guarded route). */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Session => ctx.switchToHttp().getRequest<Request & { user: Session }>().user,
);

// Every route needs "Authorization: Bearer <token>" unless it's @Public()
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request & { user?: Session }>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException('You need to be signed in');

    const session = await this.auth.session(token);
    if (!session) throw new UnauthorizedException('Your session has ended, sign in again');
    request.user = session;
    return true;
  }
}
