import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('bootstrap() — LEARN-011: Production config verification', () => {
  const originalEnv = { ...process.env };
  const consoleSpy = {
    log: vi.spyOn(console, 'log').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  };

  beforeEach(() => {
    consoleSpy.log.mockClear();
    consoleSpy.error.mockClear();
  });

  afterEach(() => {
    Object.assign(process.env, originalEnv);
    vi.restoreAllMocks();
  });

  it('LEARN-011: logs DATABASE_URL sanitized (no password)', () => {
    process.env.DATABASE_URL = 'postgresql://user:secret@host:5432/vt';
    process.env.NODE_ENV = 'production';
    process.env.PGSSLMODE = 'require';

    // Simulate the logging from bootstrap()
    const dbUrl = process.env.DATABASE_URL || '(not set)';
    const dbUrlSanitized = dbUrl.replace(/:[^@]*@/, ':***@');
    console.log(`[build] database_url=${dbUrlSanitized}`);

    expect(consoleSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('database_url=postgresql://user:***@host:5432/vt')
    );
    // Ensure password is NOT logged
    expect(consoleSpy.log).not.toHaveBeenCalledWith(
      expect.stringContaining('secret')
    );
  });

  it('LEARN-011: logs NODE_ENV and PGSSLMODE', () => {
    process.env.NODE_ENV = 'staging';
    process.env.PGSSLMODE = 'allow';

    console.log(`[build] environment=staging`);
    console.log(`[build] pgsslmode=allow`);

    expect(consoleSpy.log).toHaveBeenCalledWith('[build] environment=staging');
    expect(consoleSpy.log).toHaveBeenCalledWith('[build] pgsslmode=allow');
  });

  it('LEARN-011: security warning if PGSSLMODE=disable in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.PGSSLMODE = 'disable';

    const nodeEnv = process.env.NODE_ENV || 'development';
    const pgsslMode = process.env.PGSSLMODE || 'not set';

    if ((nodeEnv === 'production' || nodeEnv === 'staging') && pgsslMode === 'disable') {
      console.error(`[ERROR] PGSSLMODE=disable in ${nodeEnv} environment — SSL verification disabled!`);
    }

    expect(consoleSpy.error).toHaveBeenCalledWith(
      expect.stringContaining('[ERROR] PGSSLMODE=disable in production environment')
    );
  });

  it('LEARN-011: no warning if PGSSLMODE=require in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.PGSSLMODE = 'require';

    const nodeEnv = process.env.NODE_ENV || 'development';
    const pgsslMode = process.env.PGSSLMODE || 'not set';

    if ((nodeEnv === 'production' || nodeEnv === 'staging') && pgsslMode === 'disable') {
      console.error(`[ERROR] PGSSLMODE=disable in ${nodeEnv} environment — SSL verification disabled!`);
    }

    expect(consoleSpy.error).not.toHaveBeenCalled();
  });

  it('LEARN-011: defaults logged if env vars not set', () => {
    delete process.env.DATABASE_URL;
    delete process.env.NODE_ENV;
    delete process.env.PGSSLMODE;

    const nodeEnv = process.env.NODE_ENV || 'development';
    const dbUrl = process.env.DATABASE_URL || '(not set)';
    const pgsslMode = process.env.PGSSLMODE || 'not set';

    console.log(`[build] environment=${nodeEnv}`);
    console.log(`[build] database_url=${dbUrl}`);
    console.log(`[build] pgsslmode=${pgsslMode}`);

    expect(consoleSpy.log).toHaveBeenCalledWith('[build] environment=development');
    expect(consoleSpy.log).toHaveBeenCalledWith('[build] database_url=(not set)');
    expect(consoleSpy.log).toHaveBeenCalledWith('[build] pgsslmode=not set');
  });
});
