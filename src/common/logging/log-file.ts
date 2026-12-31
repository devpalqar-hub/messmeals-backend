import * as fs from 'fs';
import * as path from 'path';

/**
 * JSON-lines log files, one per kind per day: logs/api-YYYY-MM-DD.log and
 * logs/error-YYYY-MM-DD.log. Files older than LOG_RETENTION_DAYS (default 14) are
 * deleted. LOG_DIR overrides the folder.
 */
export type LogKind = 'api' | 'error';

const DEFAULT_RETENTION_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATED_LOG = /^(?:api|error)-(\d{4}-\d{2}-\d{2})\.log$/;

let prunedFor = '';

function logDir() {
  return process.env.LOG_DIR || path.join(process.cwd(), 'logs');
}

/** Calendar day in India, so a file matches the business day. */
function today(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    now,
  );
}

function prune(dir: string, now: Date) {
  const days = Number(process.env.LOG_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS;
  const oldest = today(new Date(now.getTime() - days * DAY_MS));
  for (const name of fs.readdirSync(dir)) {
    const day = DATED_LOG.exec(name)?.[1];
    if (day && day < oldest) fs.unlinkSync(path.join(dir, name));
  }
}

export function writeLog(kind: LogKind, entry: Record<string, unknown>) {
  // A logging failure must never break the request.
  try {
    const now = new Date();
    const day = today(now);
    const dir = logDir();
    fs.mkdirSync(dir, { recursive: true });
    if (prunedFor !== day) {
      prunedFor = day;
      prune(dir, now);
    }
    const line = JSON.stringify({ timestamp: now.toISOString(), ...entry });
    fs.appendFile(path.join(dir, `${kind}-${day}.log`), line + '\n', (err) => {
      if (err) process.stderr.write(`Log write failed: ${err.message}\n`);
    });
  } catch (err) {
    process.stderr.write(`Log write failed: ${(err as Error).message}\n`);
  }
}
