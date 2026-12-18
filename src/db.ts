import crypto from "crypto";
import { promisify } from "util";
import sqlite3 from "sqlite3";
import path from "path";
import fs from "fs";
import { Commission, CommissionStatus } from "./types.js";
import { sanitizeCommissionInput } from "./validation.js";

const dataFolder = path.resolve(process.cwd(), "data");
fs.mkdirSync(dataFolder, { recursive: true });

const dbPath = path.join(dataFolder, "flujopro.db");
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);
const scryptAsync = promisify(crypto.scrypt);

const mapRowToCommission = (row: any): Commission => ({
  id: String(row.id),
  clientName: String(row.clientName),
  description: String(row.description),
  price: Number(row.price),
  dueDate: String(row.dueDate),
  status: row.status as CommissionStatus,
  createdAt: String(row.createdAt),
});

const executeTransaction = async <T>(operation: () => Promise<T>): Promise<T> => {
  await new Promise<void>((resolve, reject) => {
    db.run("BEGIN IMMEDIATE", (error) => {
      if (error) return reject(error);
      resolve();
    });
  });

  try {
    const result = await operation();
    await new Promise<void>((resolve, reject) => {
      db.run("COMMIT", (error) => {
        if (error) return reject(error);
        resolve();
      });
    });
    return result;
  } catch (error) {
    await new Promise<void>((resolve) => {
      db.run("ROLLBACK", () => resolve());
    });
    throw error;
  }
};

export const initDatabase = (): Promise<void> =>
  new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(
        `CREATE TABLE IF NOT EXISTS commissions (
          id TEXT PRIMARY KEY,
          clientName TEXT NOT NULL,
          description TEXT NOT NULL,
          price REAL NOT NULL,
          dueDate TEXT NOT NULL,
          status TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          userId TEXT
        )`,
        (error) => {
          if (error) return reject(error);

          db.run(
            `CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY,
              username TEXT NOT NULL UNIQUE,
              passwordHash TEXT NOT NULL,
              salt TEXT NOT NULL,
              createdAt TEXT NOT NULL
            )`,
            (userError) => {
              if (userError) return reject(userError);

              db.run(
                `CREATE TABLE IF NOT EXISTS audit_logs (
                  id TEXT PRIMARY KEY,
                  userId TEXT,
                  eventType TEXT NOT NULL,
                  details TEXT,
                  createdAt TEXT NOT NULL
                )`,
                (auditErr) => {
                  if (auditErr) return reject(auditErr);

                  // ensure a tiny honeytoken user exists to detect credential stuffing attempts
                  db.get(`SELECT id FROM users WHERE username = ?`, ["honeypot_user"], async (hpErr, hpRow) => {
                    if (hpErr) return reject(hpErr);
                    if (!hpRow) {
                      try {
                        const hpSalt = crypto.randomBytes(16).toString("hex");
                        const hpHashBuf = (await scryptAsync("ChangeMe!!", hpSalt, 64)) as Buffer;
                        const hpId = crypto.randomUUID();
                        const hpCreated = new Date().toISOString();
                        db.run(
                          `INSERT INTO users (id, username, passwordHash, salt, createdAt) VALUES (?, ?, ?, ?, ?)`,
                          [hpId, "honeypot_user", hpHashBuf.toString("hex"), hpSalt, hpCreated],
                        );
                      } catch (e) {
                        // ignore honeytoken creation failures
                      }
                    }

                    const continueWithCount = () => {
                      if (process.env.NODE_ENV === "production") {
                        resolve();
                        return;
                      }

                      const demoUserId = process.env.ADMIN_USER ?? "admin";
                      const demoIdPrefix = `demo-${crypto.createHash("sha256").update(demoUserId).digest("hex").slice(0, 12)}`;
                      const dueDateInDays = (days: number) => {
                        const dueDate = new Date();
                        dueDate.setDate(dueDate.getDate() + days);
                        return dueDate.toISOString().slice(0, 10);
                      };
                      const sample = [
                        {
                          clientName: "Estudio Boreal",
                          description: "Landing page y dirección visual para nueva marca.",
                          price: 1450,
                          dueDate: dueDateInDays(7),
                          status: "Pendiente" as CommissionStatus,
                        },
                        {
                          clientName: "Casa Oliva",
                          description: "Tienda online y catálogo inicial de productos.",
                          price: 2800,
                          dueDate: dueDateInDays(3),
                          status: "En Proceso" as CommissionStatus,
                        },
                        {
                          clientName: "Café Lumbre",
                          description: "Menú digital y fotografía de producto.",
                          price: 680,
                          dueDate: dueDateInDays(-4),
                          status: "Entregado" as CommissionStatus,
                        },
                        {
                          clientName: "Alba Wellness",
                          description: "Campaña de lanzamiento y contenido para redes.",
                          price: 920,
                          dueDate: dueDateInDays(14),
                          status: "Pendiente" as CommissionStatus,
                        },
                      ];

                      const insert = db.prepare(
                        `INSERT OR IGNORE INTO commissions (id, clientName, description, price, dueDate, status, createdAt, userId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                      );

                      sample.forEach((commission, index) => {
                        const id = `${demoIdPrefix}-${index + 1}`;
                        const createdAt = new Date().toISOString();
                        insert.run(id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt, demoUserId);
                      });

                      insert.finalize((finalizeError) => {
                        if (finalizeError) return reject(finalizeError);
                        resolve();
                      });
                    };

                    db.all(`PRAGMA table_info(commissions)`, (pragmaError, rows: any[]) => {
                      if (pragmaError) return reject(pragmaError);

                      const hasUserId = rows.some((row) => row.name === "userId");
                      if (!hasUserId) {
                        db.run(`ALTER TABLE commissions ADD COLUMN userId TEXT`, (alterError) => {
                          if (alterError) return reject(alterError);
                          continueWithCount();
                        });
                      } else {
                        continueWithCount();
                      }
                    });
                  });
                },
              );
            },
          );
        },
      );
    });
  });

export const getCommissions = (userId: string): Promise<Commission[]> =>
  new Promise((resolve, reject) => {
    db.all(`SELECT * FROM commissions WHERE userId = ? ORDER BY dueDate ASC`, [userId], (error, rows) => {
      if (error) return reject(error);
      resolve(rows.map(mapRowToCommission));
    });
  });

export const getCommissionById = (id: string, userId: string): Promise<Commission | null> =>
  new Promise((resolve, reject) => {
    db.get(`SELECT * FROM commissions WHERE id = ? AND userId = ?`, [id, userId], (error, row) => {
      if (error) return reject(error);
      if (!row) return resolve(null);
      resolve(mapRowToCommission(row));
    });
  });

export const createCommission = async (data: unknown, userId: string): Promise<Commission> => {
  const commission = sanitizeCommissionInput(data);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  return executeTransaction(
    () =>
      new Promise<Commission>((resolve, reject) => {
        db.run(
          `INSERT INTO commissions (id, clientName, description, price, dueDate, status, createdAt, userId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt, userId],
          function (error) {
            if (error) return reject(error);
            resolve({ id, createdAt, ...commission });
          },
        );
      }),
  );
};

export const updateCommission = async (id: string, data: unknown, userId: string): Promise<Commission | null> => {
  const commission = sanitizeCommissionInput(data);
  const existing = await getCommissionById(id, userId);
  if (!existing) return null;

  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE commissions SET clientName = ?, description = ?, price = ?, dueDate = ? WHERE id = ? AND userId = ?`,
      [commission.clientName, commission.description, commission.price, commission.dueDate, id, userId],
      function (error) {
        if (error) return reject(error);
        if (this.changes === 0) return resolve(null);
        resolve({ ...existing, ...commission, status: existing.status });
      },
    );
  });
};

export const deleteCommission = (id: string, userId: string): Promise<boolean> =>
  new Promise((resolve, reject) => {
    db.run(`DELETE FROM commissions WHERE id = ? AND userId = ?`, [id, userId], function (error) {
      if (error) return reject(error);
      resolve(this.changes > 0);
    });
  });

export const cycleCommissionStatus = async (id: string, userId: string): Promise<Commission | null> => {
  const existing = await getCommissionById(id, userId);
  if (!existing) return null;

  const nextStatus = existing.status === "Pendiente" ? "En Proceso" : existing.status === "En Proceso" ? "Entregado" : "Pendiente";

  return new Promise((resolve, reject) => {
    db.run(`UPDATE commissions SET status = ? WHERE id = ? AND userId = ?`, [nextStatus, id, userId], function (error) {
      if (error) return reject(error);
      if (this.changes === 0) return resolve(null);
      resolve({ ...existing, status: nextStatus });
    });
  });
};

const mapRowToUser = (row: any) => ({
  id: String(row.id),
  username: String(row.username),
  passwordHash: String(row.passwordHash),
  salt: String(row.salt),
  createdAt: String(row.createdAt),
});

export type UserRecord = {
  id: string;
  username: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
};

export const getUserByUsername = (username: string): Promise<UserRecord | null> =>
  new Promise((resolve, reject) => {
    db.get(`SELECT * FROM users WHERE username = ?`, [username], (error, row) => {
      if (error) return reject(error);
      if (!row) return resolve(null);
      resolve(mapRowToUser(row));
    });
  });

export const getUsernameById = (id: string): Promise<string | null> =>
  new Promise((resolve, reject) => {
    db.get(`SELECT username FROM users WHERE id = ?`, [id], (error, row: { username: string } | undefined) => {
      if (error) return reject(error);
      resolve(row ? String(row.username) : null);
    });
  });

export const createUser = async (username: string, password: string): Promise<string> => {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = (await scryptAsync(password, salt, 64)) as Buffer;
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  return executeTransaction(
    () =>
      new Promise<string>((resolve, reject) => {
        db.run(
          `INSERT INTO users (id, username, passwordHash, salt, createdAt) VALUES (?, ?, ?, ?, ?)`,
          [id, username, passwordHash.toString("hex"), salt, createdAt],
          function (error) {
            if (error) return reject(error);
            resolve(id);
          },
        );
      }),
  );
};

export const createAuditLog = (userId: string | null, eventType: string, details?: unknown): Promise<void> => {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const detailsText = details ? JSON.stringify(details) : null;

  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO audit_logs (id, userId, eventType, details, createdAt) VALUES (?, ?, ?, ?, ?)`,
      [id, userId, eventType, detailsText, createdAt],
      function (error) {
        if (error) return reject(error);
        resolve();
      },
    );
  });
};
