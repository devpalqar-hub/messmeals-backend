import { ConsoleLogger } from '@nestjs/common';
import { writeLog } from './log-file';

/**
 * Nest's console logger, with every error and warning also saved to the error log —
 * including those from background jobs that have no HTTP request. Failed requests
 * are written by HttpExceptionFilter with more detail, so they are skipped here.
 */
export class AppLogger extends ConsoleLogger {
  error(message: any, ...rest: any[]) {
    super.error(message, ...rest);
    this.persist('error', message, rest);
  }

  warn(message: any, ...rest: any[]) {
    super.warn(message, ...rest);
    this.persist('warn', message, rest);
  }

  private persist(level: string, message: unknown, rest: unknown[]) {
    // Nest passes (message, stack?, context?); the context is always last.
    const params = rest.filter((p) => p !== undefined);
    const context =
      params.length && !String(params.at(-1)).includes('\n')
        ? String(params.pop())
        : this.context;
    if (context === 'ExceptionsFilter') return;
    writeLog('error', {
      level,
      context,
      message: message instanceof Error ? message.message : message,
      ...(message instanceof Error ? { stack: message.stack } : {}),
      ...(params.length ? { stack: params.map(String).join('\n') } : {}),
    });
  }
}
