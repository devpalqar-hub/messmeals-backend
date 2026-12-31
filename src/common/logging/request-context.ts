import { Request } from 'express';

/** Who made the request, from what the JWT guard put on req.user. */
export function requestUser(req: Request) {
  const user = (req as any).user;
  return user
    ? {
        id: user.id as string,
        name: (user.name ?? user.email ?? null) as string | null,
        role: user.role as string,
      }
    : undefined;
}
