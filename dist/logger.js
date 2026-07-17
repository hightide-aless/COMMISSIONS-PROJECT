const safeString = (v) => {
    try {
        if (typeof v === 'string')
            return v;
        return JSON.stringify(v);
    }
    catch {
        return String(v);
    }
};
const write = (level, message, meta) => {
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
export const info = (message, meta) => write('info', message, meta);
export const warn = (message, meta) => write('warn', message, meta);
export const error = (message, meta) => write('error', message, meta);
export const audit = (message, meta) => write('audit', message, meta);
export default { info, warn, error, audit };
