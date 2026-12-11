import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

const DEFAULT_CONNECTION_LIMIT = '10';
const DEFAULT_POOL_TIMEOUT = '20';

function resolvePooledDatasourceUrl(rawUrl?: string): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return undefined;

  const extra: string[] = [];
  if (!/[?&]connection_limit=/i.test(trimmed)) {
    extra.push(`connection_limit=${DEFAULT_CONNECTION_LIMIT}`);
  }
  if (!/[?&]pool_timeout=/i.test(trimmed)) {
    extra.push(`pool_timeout=${DEFAULT_POOL_TIMEOUT}`);
  }
  if (extra.length === 0) return trimmed;

  const sep =
    trimmed.endsWith('?') || trimmed.endsWith('&')
      ? ''
      : trimmed.includes('?')
        ? '&'
        : '?';
  return `${trimmed}${sep}${extra.join('&')}`;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const datasourceUrl = resolvePooledDatasourceUrl(process.env.DATABASE_URL);
    super({
      ...(datasourceUrl ? { datasourceUrl } : {}),
      log:
        process.env.NODE_ENV === 'development'
          ? ['query', 'info', 'warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
