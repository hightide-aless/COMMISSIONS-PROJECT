import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import connectSqlite3 from "connect-sqlite3";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { initDatabase, getCommissions, createCommission, updateCommission, deleteCommission, cycleCommissionStatus, createUser, getUserByUsername } from "./db.js";
import { validateCommissionInput } from "./validation.js";
import type { CommissionStatus } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");
const dataDir = path.join(rootDir, "data");
fs.mkdirSync(dataDir, { recursive: true });

const SQLiteStore: any = connectSqlite3(session);

const app = express();
const port = Number(process.env.PORT) || 3000;
const adminUser = process.env.ADMIN_USER ?? "admin";
const adminPassword = process.env.ADMIN_PASSWORD ?? "Password123!";
const sessionSecret = process.env.SESSION_SECRET ?? "flujopro-secret";

app.use(express.json());
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
    cookie: {
      maxAge: 1000 * 60 * 60 * 2,
    },
  }),
);

const getSessionUserId = (req: Request): string | null => {
  return req.session ? (req.session as any).userId ?? null : null;
};

const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  if (req.session && (req.session as any).authenticated && getSessionUserId(req)) {
    return next();
  }

  res.status(401).json({ error: "Unauthorized" });
};

app.post("/api/auth/login", async (req: Request, res: Response) => {
  const { username, password } = req.body as Record<string, unknown>;
  const normalizedUsername = String(username ?? "").trim();
  const normalizedPassword = String(password ?? "");

  if (!normalizedUsername || !normalizedPassword) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  if (normalizedUsername === adminUser && normalizedPassword === adminPassword) {
    if (req.session) {
      (req.session as any).authenticated = true;
      (req.session as any).userId = normalizedUsername;
    }
    return res.json({ authenticated: true });
  }

  try {
    const user = await getUserByUsername(normalizedUsername);
    if (user) {
      const hash = crypto.scryptSync(normalizedPassword, user.salt, 64).toString("hex");
      if (hash === user.passwordHash) {
        if (req.session) {
          (req.session as any).authenticated = true;
          (req.session as any).userId = user.id;
        }
        return res.json({ authenticated: true });
      }
    }
  } catch {
    // ignore and return invalid credentials
  }

  return res.status(401).json({ error: "Invalid credentials" });
});

app.post("/api/auth/logout", requireAuth, (req: Request, res: Response) => {
  req.session?.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: "Failed to log out" });
    }
    res.json({ authenticated: false });
  });
});

app.post("/api/auth/signup", async (req: Request, res: Response) => {
  const { username, password } = req.body as Record<string, unknown>;
  const normalizedUsername = String(username ?? "").trim();
  const normalizedPassword = String(password ?? "");

  if (normalizedUsername.length < 3 || normalizedUsername.length > 50 || normalizedPassword.length < 8) {
    return res.status(400).json({ error: "Invalid username or password" });
  }

  try {
    const existingUser = await getUserByUsername(normalizedUsername);
    if (existingUser) {
      return res.status(409).json({ error: "El nombre de usuario ya existe" });
    }

    const newUserId = await createUser(normalizedUsername, normalizedPassword);
    if (req.session) {
      (req.session as any).authenticated = true;
      (req.session as any).userId = newUserId;
    }
    res.status(201).json({ authenticated: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to create user" });
  }
});

app.get("/api/auth/status", (req: Request, res: Response) => {
  res.json({ authenticated: Boolean(req.session && (req.session as any).authenticated) });
});

app.get("/api/commissions", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getSessionUserId(req);
    const commissions = await getCommissions(userId!);
    res.json(commissions);
  } catch (error) {
    res.status(500).json({ error: "Could not load commissions" });
  }
});

app.post("/api/commissions", requireAuth, async (req: Request, res: Response) => {
  const commission = {
    clientName: String((req.body as any).clientName ?? ""),
    description: String((req.body as any).description ?? ""),
    price: Number((req.body as any).price),
    dueDate: String((req.body as any).dueDate ?? ""),
    status: (String((req.body as any).status ?? "Pendiente") as CommissionStatus),
  };

  if (!validateCommissionInput(commission)) {
    return res.status(400).json({ error: "Invalid commission data" });
  }

  try {
    const userId = getSessionUserId(req);
    const created = await createCommission(commission, userId!);
    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ error: "Failed to create commission" });
  }
});

app.put("/api/commissions/:id", requireAuth, async (req: Request, res: Response) => {
  const { id } = req.params;
  const commission = req.body;

  if (!validateCommissionInput(commission)) {
    return res.status(400).json({ error: "Invalid commission data" });
  }

  try {
    const userId = getSessionUserId(req);
    const updated = await updateCommission(id, commission, userId!);
    if (!updated) {
      return res.status(404).json({ error: "Commission not found" });
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: "Failed to update commission" });
  }
});

app.patch("/api/commissions/:id/status", requireAuth, async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const userId = getSessionUserId(req);
    const updated = await cycleCommissionStatus(id, userId!);
    if (!updated) {
      return res.status(404).json({ error: "Commission not found" });
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: "Failed to update commission status" });
  }
});

app.delete("/api/commissions/:id", requireAuth, async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const userId = getSessionUserId(req);
    const removed = await deleteCommission(id, userId!);
    if (!removed) {
      return res.status(404).json({ error: "Commission not found" });
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete commission" });
  }
});

app.use(express.static(rootDir));

app.get("*", (_req: Request, res: Response) => {
  res.sendFile(path.join(rootDir, "index.html"));
});

initDatabase()
  .then(() => {
    app.listen(port, () => {
      // eslint-disable-next-line no-console
      console.log(`Server listening on http://localhost:${port}`);
    });
  })
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error("Failed to initialize database", error);
    process.exit(1);
  });
