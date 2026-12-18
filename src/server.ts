import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import FileStoreFactory from "session-file-store";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { initDatabase, getCommissions, createCommission, updateCommission, deleteCommission, cycleCommissionStatus, createUser, getUserByUsername, getUsernameById, createAuditLog } from "./db.js";
import { validateCommissionInput, sanitizeServerText, validatePassword } from "./validation.js";
import logger from "./logger.js";
import type { CommissionStatus } from "./types.js";

const envFilePath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envFilePath)) {
  process.loadEnvFile(envFilePath);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");
const dataDir = path.join(rootDir, "data");
fs.mkdirSync(dataDir, { recursive: true });

const FileStore = FileStoreFactory(session);

const app = express();
const port = Number(process.env.PORT) || 3000;
const adminUser = process.env.ADMIN_USER ?? "admin";
const adminPassword = process.env.ADMIN_PASSWORD ?? "Password123!";
const sessionSecret = process.env.SESSION_SECRET ?? "flujopro-secret";
const isProduction = process.env.NODE_ENV === "production";

const setNoStoreHeaders = (res: Response): void => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
};

if (isProduction && !process.env.ADMIN_PASSWORD) {
  throw new Error("ADMIN_PASSWORD must be configured in production");
}
if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be configured in production");
}

const trustProxySetting = process.env.TRUST_PROXY ?? "loopback";
const trustProxy = /^\d+$/.test(trustProxySetting) ? Number(trustProxySetting) : trustProxySetting;
if (typeof trustProxy === "number" && !Number.isSafeInteger(trustProxy)) {
  throw new Error("TRUST_PROXY must be a safe non-negative hop count or a trusted proxy address/subnet");
}
app.set("trust proxy", trustProxy);
app.disable("x-powered-by");
app.use(express.json({ limit: "10kb", strict: true }));
app.use((req: Request, res: Response, next: NextFunction) => {
  if (isProduction && req.path !== "/healthz" && !req.secure) {
    const host = String(req.headers.host ?? "").replace(/[\r\n]/g, "");
    const url = String(req.originalUrl ?? "").replace(/[\r\n]/g, "");
    return res.redirect(301, `https://${host}${url}`);
  }
  next();
});
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith("/api/")) {
    setNoStoreHeaders(res);
  } else if (req.method === "GET" && (req.path === "/" || req.path.toLowerCase().endsWith(".html"))) {
    setNoStoreHeaders(res);
  }
  next();
});
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=(), fullscreen=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  if (isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self';`
  );
  next();
});
app.get("/healthz", (_req: Request, res: Response) => {
  res.status(200).json({ status: "ok" });
});
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: new FileStore({ path: path.join(dataDir, "sessions") }),
    cookie: {
      maxAge: 1000 * 60 * 60 * 2,
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
    },
    rolling: true,
  }),
);

const getSessionUserId = (req: Request): string | null => {
  return req.session ? (req.session as any).userId ?? null : null;
};

const regenerateSession = (req: Request): Promise<void> =>
  new Promise((resolve, reject) => {
    req.session?.regenerate((error) => {
      if (error) return reject(error);
      resolve();
    });
  });

const withSessionAuth = async (req: Request, userId: string, username: string): Promise<void> => {
  await regenerateSession(req);
  if (req.session) {
    (req.session as any).authenticated = true;
    (req.session as any).userId = userId;
    (req.session as any).username = username;
  }
};

const rateLimits = new Map<string, { count: number; windowStart: number }>();
const loginFailures = new Map<string, { count: number; windowStart: number }>();

const getLoginKey = (req: Request): string => {
  const username = String(req.body?.username ?? "").trim().toLowerCase();
  return `${req.ip}-${username}`;
};

const recordLoginFailure = (req: Request): void => {
  const key = getLoginKey(req);
  const now = Date.now();
  const state = loginFailures.get(key);
  if (!state || now - state.windowStart > 15 * 60_000) {
    loginFailures.set(key, { count: 1, windowStart: now });
    return;
  }
  state.count += 1;
};

const shouldBlockLogin = (req: Request): boolean => {
  const key = getLoginKey(req);
  const now = Date.now();
  const state = loginFailures.get(key);
  return Boolean(state && now - state.windowStart <= 15 * 60_000 && state.count >= 8);
};

const delayIfNeeded = async (req: Request): Promise<void> => {
  const key = getLoginKey(req);
  const now = Date.now();
  const state = loginFailures.get(key);
  if (!state || now - state.windowStart > 15 * 60_000) {
    return;
  }
  if (state.count >= 4) {
    const delay = Math.min(2000, (state.count - 3) * 500);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
};
const rateLimit = (limit: number, windowMs: number) => (req: Request, res: Response, next: NextFunction) => {
  const key = `${req.ip}-${req.originalUrl.split("?")[0]}`;
  const now = Date.now();
  const state = rateLimits.get(key);

  if (!state || now - state.windowStart > windowMs) {
    rateLimits.set(key, { count: 1, windowStart: now });
    return next();
  }

  if (state.count >= limit) {
    logger.warn(`Rate limit exceeded for ${req.ip} on ${req.method} ${req.originalUrl}`, { ip: req.ip, method: req.method, url: req.originalUrl });
    createAuditLog(null, 'rate_limit', { ip: req.ip, method: req.method, url: req.originalUrl }).catch(() => {});
    return res.status(429).json({ error: "Too many requests" });
  }

  state.count += 1;
  next();
};

const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  if (req.session && (req.session as any).authenticated && getSessionUserId(req)) {
    return next();
  }

  console.warn(`Access control failure: unauthenticated request to ${req.method} ${req.originalUrl}`);
  logger.warn(`Access control failure: unauthenticated request to ${req.method} ${req.originalUrl}`, { ip: req.ip, method: req.method, url: req.originalUrl });
  createAuditLog(null, 'access_control_failure', { ip: req.ip, method: req.method, url: req.originalUrl }).catch(() => {});
  res.status(401).json({ error: "Unauthorized" });
};

const requireBody = (req: Request, res: Response, next: NextFunction) => {
  if (!req.is("application/json")) {
    logger.warn("Unsupported media type", { path: req.path, method: req.method, ip: req.ip });
    return res.status(415).json({ error: "Unsupported media type" });
  }
  next();
};

const asyncHandler = (handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("Unhandled route error", { method: req.method, path: req.path, ip: req.ip, message });
      createAuditLog(getSessionUserId(req), "route_error", { method: req.method, path: req.path, ip: req.ip, message }).catch(() => {});
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    });
  };

app.post("/api/auth/login", rateLimit(6, 60_000), requireBody, asyncHandler(async (req: Request, res: Response) => {
  const { username, password } = req.body as Record<string, unknown>;
  const normalizedUsername = sanitizeServerText(String(username ?? "")).trim();
  const normalizedPassword = String(password ?? "");

  if (shouldBlockLogin(req)) {
    logger.warn("Blocked brute force attempt", { ip: req.ip, username: normalizedUsername });
    return res.status(429).json({ error: "Too many login attempts" });
  }

  await delayIfNeeded(req);

  if (!normalizedUsername || !normalizedPassword) {
    recordLoginFailure(req);
    createAuditLog(null, "login_failure", { ip: req.ip, username: normalizedUsername }).catch(() => {});
    return res.status(401).json({ error: "Invalid username or password" });
  }

  if (normalizedUsername === adminUser && normalizedPassword === adminPassword) {
    await withSessionAuth(req, normalizedUsername, normalizedUsername);
    createAuditLog(normalizedUsername, "login_success", { ip: req.ip }).catch(() => {});
    return res.json({ authenticated: true, username: normalizedUsername });
  }

  try {
    const user = await getUserByUsername(normalizedUsername);
    if (user) {
      const scryptAsync = (await import("util")).promisify(crypto.scrypt);
      const hashBuffer = (await scryptAsync(normalizedPassword, user.salt, 64)) as Buffer;
      const storedHash = Buffer.from(user.passwordHash, "hex");
      if (hashBuffer.length === storedHash.length && crypto.timingSafeEqual(hashBuffer, storedHash)) {
        await withSessionAuth(req, user.id, user.username);
        createAuditLog(user.id, "login_success", { ip: req.ip, username: normalizedUsername }).catch(() => {});
        return res.json({ authenticated: true, username: user.username });
      }
    }
  } catch (error) {
    throw error;
  }

  recordLoginFailure(req);
  createAuditLog(null, "login_failure", { ip: req.ip, username: normalizedUsername }).catch(() => {});

  return res.status(401).json({ error: "Invalid username or password" });
}));

app.post("/api/auth/logout", requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const userId = getSessionUserId(req);
  const destroySession = () =>
    new Promise<void>((resolve, reject) => {
      req.session?.destroy((error) => {
        if (error) return reject(error);
        resolve();
      });
    });

  try {
    await destroySession();
    res.clearCookie("connect.sid", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
    });
    createAuditLog(userId, "logout", { ip: req.ip }).catch(() => {});
    res.json({ authenticated: false });
  } catch (error) {
    logger.error("Failed to destroy session during logout", { ip: req.ip, message: error instanceof Error ? error.message : String(error) });
    createAuditLog(userId, "logout_failure", { ip: req.ip }).catch(() => {});
    res.status(500).json({ error: "Failed to log out" });
  }
}));

app.post("/api/auth/signup", rateLimit(3, 60_000), requireBody, asyncHandler(async (req: Request, res: Response) => {
  const { username, password } = req.body as Record<string, unknown>;
  const normalizedUsername = sanitizeServerText(String(username ?? "")).trim();
  const normalizedPassword = String(password ?? "");

  if (normalizedUsername.length < 3 || normalizedUsername.length > 50) {
    return res.status(400).json({ error: "El usuario debe tener entre 3 y 50 caracteres." });
  }
  if (!validatePassword(normalizedPassword)) {
    return res.status(400).json({ error: "La contraseña debe tener al menos 12 caracteres y no ser común o fácil de adivinar." });
  }

  const existingUser = await getUserByUsername(normalizedUsername);
  if (existingUser) {
    return res.status(409).json({ error: "El nombre de usuario ya existe" });
  }

  const newUserId = await createUser(normalizedUsername, normalizedPassword);
  await withSessionAuth(req, newUserId, normalizedUsername);
  createAuditLog(newUserId, "user_signup", { ip: req.ip, username: normalizedUsername }).catch(() => {});
  res.status(201).json({ authenticated: true, username: normalizedUsername });
}));

app.get("/api/auth/status", asyncHandler(async (req: Request, res: Response) => {
  const session = req.session as any;
  const authenticated = Boolean(session && session.authenticated);
  let username = authenticated && typeof session.username === "string" ? session.username : null;

  if (authenticated && !username) {
    const userId = getSessionUserId(req);
    if (userId === adminUser) {
      username = adminUser;
    } else if (userId) {
      username = await getUsernameById(userId);
    }
  }

  res.json({ authenticated, username });
}));

app.get("/api/commissions", requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const userId = getSessionUserId(req);
  const commissions = await getCommissions(userId!);
  res.json(commissions);
}));

app.post("/api/commissions", rateLimit(10, 60_000), requireAuth, requireBody, asyncHandler(async (req: Request, res: Response) => {
  const commission = {
    clientName: sanitizeServerText(String((req.body as any).clientName ?? "")),
    description: sanitizeServerText(String((req.body as any).description ?? "")),
    price: Number((req.body as any).price),
    dueDate: String((req.body as any).dueDate ?? ""),
    status: (String((req.body as any).status ?? "Pendiente") as CommissionStatus),
  };

  if (!validateCommissionInput(commission)) {
    return res.status(400).json({ error: "Invalid commission data" });
  }

  const userId = getSessionUserId(req);
  const created = await createCommission(commission, userId!);
  res.status(201).json(created);
}));

app.put("/api/commissions/:id", rateLimit(10, 60_000), requireAuth, requireBody, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const commission = req.body;

  if (!validateCommissionInput(commission)) {
    return res.status(400).json({ error: "Invalid commission data" });
  }

  const userId = getSessionUserId(req);
  const updated = await updateCommission(id, commission, userId!);
  if (!updated) {
    logger.warn(`Access control failure: user ${userId} failed to update commission ${id}`, { userId, commissionId: id });
    createAuditLog(userId, "commission_update_denied", { commissionId: id }).catch(() => {});
    return res.status(404).json({ error: "Commission not found" });
  }
  res.json(updated);
}));

app.patch("/api/commissions/:id/status", rateLimit(10, 60_000), requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const userId = getSessionUserId(req);
  const updated = await cycleCommissionStatus(id, userId!);
  if (!updated) {
    logger.warn(`Access control failure: user ${userId} failed to change status for commission ${id}`, { userId, commissionId: id });
    createAuditLog(userId, "commission_status_change_denied", { commissionId: id }).catch(() => {});
    return res.status(404).json({ error: "Commission not found" });
  }
  res.json(updated);
}));

app.delete("/api/commissions/:id", rateLimit(10, 60_000), requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const userId = getSessionUserId(req);
  const removed = await deleteCommission(id, userId!);
  if (!removed) {
    logger.warn(`Access control failure: user ${userId} failed to delete commission ${id}`, { userId, commissionId: id });
    createAuditLog(userId, "commission_delete_denied", { commissionId: id }).catch(() => {});
    return res.status(404).json({ error: "Commission not found" });
  }
  res.json({ success: true });
}));

app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith("/.") || req.path.includes("/.")) {
    logger.warn(`Blocked dotfile access: ${req.method} ${req.originalUrl}`, { method: req.method, url: req.originalUrl });
    createAuditLog(null, 'dotfile_access_blocked', { method: req.method, url: req.originalUrl }).catch(() => {});
    return res.status(404).send("Not found");
  }
  next();
});

app.use(express.static(rootDir, {
  dotfiles: "deny",
  setHeaders: (res, filePath) => {
    if (filePath.toLowerCase().endsWith(".html")) {
      setNoStoreHeaders(res);
    }
  },
}));

app.get("/api/*", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found" });
});

app.get("*", (_req: Request, res: Response) => {
  setNoStoreHeaders(res);
  res.sendFile(path.join(rootDir, "index.html"));
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error("Unhandled server error", { message: String(err?.message ?? err) });
  createAuditLog(null, 'unhandled_server_error', { message: String(err?.message ?? err) }).catch(() => {});
  res.status(500).json({ error: "Internal server error" });
});

initDatabase()
  .then(() => {
    app.listen(port, () => {
      logger.info(`Server listening on http://localhost:${port}`);
    });
  })
  .catch((error: unknown) => {
    logger.error("Failed to initialize database", { error: String(error) });
    createAuditLog(null, 'db_init_failed', { error: String(error) }).catch(() => {});
    process.exit(1);
  });
