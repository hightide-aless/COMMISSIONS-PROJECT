export type LogLevel = 'info' | 'warn' | 'error' | 'audit';

const safeString = (v: unknown): string => {
  try {
    if (typeof v === 'string') return v;
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};

const write = (level: LogLevel, message: string, meta?: Record<string, unknown>) => {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message: safeString(message),
    ...(meta ? { meta } : {}),
  };
  // Write structured JSON to stdout for log collectors to pick up
  // Avoid logging secrets in `meta` — callers are responsible for redaction.
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(entry));
};

export const info = (message: string, meta?: Record<string, unknown>) => write('info', message, meta);
export const warn = (message: string, meta?: Record<string, unknown>) => write('warn', message, meta);
export const error = (message: string, meta?: Record<string, unknown>) => write('error', message, meta);
export const audit = (message: string, meta?: Record<string, unknown>) => write('audit', message, meta);

export default { info, warn, error, audit };
