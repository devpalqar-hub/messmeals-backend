import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { writeLog } from './log-file';
import { redact } from './redact';
import { requestUser } from './request-context';

const logger = new Logger('HTTP');
/** Not API calls; logged only when they fail. */
const QUIET_PATHS = /^\/(api-docs|uploads|favicon\.ico)/;

/**
 * Logs one line per API call once the response is sent (or the client gives up):
 * who, what, status and duration. Runs as plain middleware so that requests
 * rejected by guards and unknown routes are logged too.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const startedAt = Date.now();
  const requestId = randomUUID();
  (req as any).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.once('close', () => {
    const [path] = req.originalUrl.split('?');
    const status = res.statusCode;
    if (req.method === 'OPTIONS' || (QUIET_PATHS.test(path) && status < 400)) {
      return;
    }
    const durationMs = Date.now() - startedAt;
    const user = requestUser(req);
    const aborted = !res.writableFinished;
    const who = user ? `${user.name ?? user.id} (${user.role})` : 'anonymous';

    logger.log(
      `${req.method} ${path} ${status} ${durationMs}ms — ${who}` +
        (aborted ? ' [aborted]' : ''),
    );
    writeLog('api', {
      requestId,
      method: req.method,
      path,
      ...(Object.keys(req.query ?? {}).length
        ? { query: redact(req.query) }
        : {}),
      status,
      durationMs,
      userId: user?.id ?? null,
      userName: user?.name ?? null,
      role: user?.role ?? null,
      ip: req.ip,
      ...(aborted ? { aborted } : {}),
    });
  });

  next();
}
