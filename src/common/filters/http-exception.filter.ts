import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { writeLog } from '../logging/log-file';
import { redact } from '../logging/redact';
import { requestUser } from '../logging/request-context';

/**
 * Global error logger + response formatter. Catches every exception thrown
 * anywhere in the app (controllers, guards, pipes) and:
 *  - logs it (console via Nest's Logger, plus a persisted line in
 *    `logs/error-YYYY-MM-DD.log`) with full request context — method/path/query/body
 *    (sensitive fields redacted), the authenticated user (if any), the
 *    *actual* validation/error detail (not just the exception's generic
 *    class message), and a full stack trace for server errors,
 *  - returns a consistent JSON error response.
 *
 * Registered globally in main.ts via `app.useGlobalFilters(...)`.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionsFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    // For expected/handled errors (BadRequestException, NotFoundException, ...) keep
    // returning whatever body the exception carries — unchanged from before. For
    // anything unexpected, never leak the raw error/stack to the client — just a
    // generic message; the real detail still goes to the logs below.
    const message = isHttpException
      ? exception.getResponse()
      : 'Internal server error';

    // The *detailed* error — e.g. for a ValidationPipe failure this pulls out the
    // actual per-field messages ("phone must be a valid phone number", ...) instead
    // of just the exception's generic class message ("Bad Request Exception").
    const detail = this.extractDetail(exception, isHttpException, message);
    const stack = exception instanceof Error ? exception.stack : undefined;
    const timestamp = new Date().toISOString();
    const user = requestUser(request);
    const [path] = request.url.split('?');

    // Server errors (5xx, including anything that isn't an HttpException at
    // all) are real bugs — log with the full stack. Client errors (4xx) are
    // expected/handled — log a quieter one-liner so real problems don't get
    // buried under routine 400/404s.
    const summary = Array.isArray(detail) ? detail.join('; ') : detail;
    const who = user ? (user.name ?? user.id) : 'anonymous';
    const logLine = `${request.method} ${path} -> ${status} ${summary} — ${who}`;
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(logLine, stack);
    } else {
      this.logger.warn(logLine);
    }

    writeLog('error', {
      level: status >= HttpStatus.INTERNAL_SERVER_ERROR ? 'error' : 'warn',
      requestId: (request as any).requestId,
      method: request.method,
      path,
      statusCode: status,
      message: detail,
      userId: user?.id ?? null,
      userName: user?.name ?? null,
      role: user?.role ?? null,
      ...(Object.keys(request.query ?? {}).length
        ? { query: redact(request.query) }
        : {}),
      ...(this.hasBody(request.body) ? { body: redact(request.body) } : {}),
      ...(status >= HttpStatus.INTERNAL_SERVER_ERROR && stack ? { stack } : {}),
    });

    response.status(status).json({
      success: false,
      statusCode: status,
      timestamp,
      path: request.url,
      message,
    });
  }

  /** Pulls the real, human-readable error detail out of an exception. */
  private extractDetail(
    exception: unknown,
    isHttpException: boolean,
    responseBody: unknown,
  ): string | string[] {
    if (isHttpException) {
      if (typeof responseBody === 'string') return responseBody;
      const innerMessage = (responseBody as any)?.message;
      if (Array.isArray(innerMessage)) return innerMessage; // e.g. ValidationPipe's per-field errors
      if (typeof innerMessage === 'string') return innerMessage;
    }
    return exception instanceof Error ? exception.message : String(exception);
  }

  private hasBody(body: unknown): boolean {
    return !!body && typeof body === 'object' && Object.keys(body).length > 0;
  }
}
