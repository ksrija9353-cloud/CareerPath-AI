import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export class PostgresNotConfiguredError extends Error {
  constructor() {
    super(
      'PostgreSQL database is not configured. Set PGHOST, PGDATABASE, PGUSER, and PGPASSWORD (or DATABASE_URL) on the server.',
    );
    this.name = 'PostgresNotConfiguredError';
  }
}

export class DatabaseQueryError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'DatabaseQueryError';
    this.code = code;
  }
}

export function isPostgresConfigured(): boolean {
  if (process.env.DATABASE_URL?.trim()) {
    return true;
  }
  return Boolean(
    process.env.PGHOST?.trim() &&
      process.env.PGDATABASE?.trim() &&
      process.env.PGUSER?.trim() &&
      process.env.PGPASSWORD !== undefined &&
      process.env.PGPASSWORD !== '',
  );
}

let poolInstance: Pool | null = null;

export function getPgPool(): Pool {
  if (!isPostgresConfigured()) {
    throw new PostgresNotConfiguredError();
  }
  if (!poolInstance) {
    const useSsl = process.env.PGSSL === 'true';
    if (process.env.DATABASE_URL?.trim()) {
      poolInstance = new Pool({
        connectionString: process.env.DATABASE_URL.trim(),
        ssl: useSsl ? { rejectUnauthorized: false } : false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
    } else {
      const portNum = Number(process.env.PGPORT || 5432);
      poolInstance = new Pool({
        host: process.env.PGHOST!.trim(),
        port: Number.isFinite(portNum) ? portNum : 5432,
        database: process.env.PGDATABASE!.trim(),
        user: process.env.PGUSER!.trim(),
        password: process.env.PGPASSWORD!,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
    }

    poolInstance.on('error', (err) => {
      console.error('Unexpected PostgreSQL idle client error:', err.message);
    });
  }
  return poolInstance;
}

function mapPgError(err: unknown): DatabaseQueryError {
  const pgErr = err as { code?: string; message?: string };
  const code = typeof pgErr?.code === 'string' ? pgErr.code : undefined;

  if (code === '23505') {
    return new DatabaseQueryError('A record with this unique identifier already exists.', code);
  }
  if (code === '23503') {
    return new DatabaseQueryError('Referenced parent record does not exist.', code);
  }
  if (code === '23514') {
    return new DatabaseQueryError('Input value failed database validation constraints.', code);
  }
  if (code === '42P01') {
    return new DatabaseQueryError(
      'Database tables are not initialized. Please run database/schema.sql first.',
      code,
    );
  }

  return new DatabaseQueryError('Database operation failed.', code);
}

export async function pgQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  const pool = getPgPool();
  try {
    return await pool.query<T>(text, params);
  } catch (err) {
    console.error('PostgreSQL query error:', err instanceof Error ? err.message : err);
    throw mapPgError(err);
  }
}

export async function withPgTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    if (err instanceof DatabaseQueryError || err instanceof PostgresNotConfiguredError) {
      throw err;
    }
    console.error('PostgreSQL transaction error:', err instanceof Error ? err.message : err);
    throw mapPgError(err);
  } finally {
    client.release();
  }
}
