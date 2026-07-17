import crypto from "crypto";
import { promisify } from "util";
import sqlite3 from "sqlite3";
import path from "path";
import fs from "fs";
import { sanitizeCommissionInput } from "./validation.js";
const dataFolder = path.resolve(process.cwd(), "data");
fs.mkdirSync(dataFolder, { recursive: true });
const dbPath = path.join(dataFolder, "flujopro.db");
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);
const scryptAsync = promisify(crypto.scrypt);
const mapRowToCommission = (row) => ({
    id: String(row.id),
    clientName: String(row.clientName),
    description: String(row.description),
    price: Number(row.price),
    dueDate: String(row.dueDate),
    status: row.status,
    createdAt: String(row.createdAt),
});
const executeTransaction = async (operation) => {
    await new Promise((resolve, reject) => {
        db.run("BEGIN IMMEDIATE", (error) => {
            if (error)
                return reject(error);
            resolve();
        });
    });
    try {
        const result = await operation();
        await new Promise((resolve, reject) => {
            db.run("COMMIT", (error) => {
                if (error)
                    return reject(error);
                resolve();
            });
        });
        return result;
    }
    catch (error) {
        await new Promise((resolve) => {
            db.run("ROLLBACK", () => resolve());
        });
        throw error;
    }
};
export const initDatabase = () => new Promise((resolve, reject) => {
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS commissions (
          id TEXT PRIMARY KEY,
          clientName TEXT NOT NULL,
          description TEXT NOT NULL,
          price REAL NOT NULL,
          dueDate TEXT NOT NULL,
          status TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          userId TEXT
        )`, (error) => {
            if (error)
                return reject(error);
            db.run(`CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY,
              username TEXT NOT NULL UNIQUE,
              passwordHash TEXT NOT NULL,
              salt TEXT NOT NULL,
              createdAt TEXT NOT NULL
            )`, (userError) => {
                if (userError)
                    return reject(userError);
                db.run(`CREATE TABLE IF NOT EXISTS audit_logs (
                  id TEXT PRIMARY KEY,
                  userId TEXT,
                  eventType TEXT NOT NULL,
                  details TEXT,
                  createdAt TEXT NOT NULL
                )`, (auditErr) => {
                    if (auditErr)
                        return reject(auditErr);
                    // ensure a tiny honeytoken user exists to detect credential stuffing attempts
                    db.get(`SELECT id FROM users WHERE username = ?`, ["honeypot_user"], async (hpErr, hpRow) => {
                        if (hpErr)
                            return reject(hpErr);
                        if (!hpRow) {
                            try {
                                const hpSalt = crypto.randomBytes(16).toString("hex");
                                const hpHashBuf = (await scryptAsync("ChangeMe!!", hpSalt, 64));
                                const hpId = crypto.randomUUID();
                                const hpCreated = new Date().toISOString();
                                db.run(`INSERT INTO users (id, username, passwordHash, salt, createdAt) VALUES (?, ?, ?, ?, ?)`, [hpId, "honeypot_user", hpHashBuf.toString("hex"), hpSalt, hpCreated]);
                            }
                            catch (e) {
                                // ignore honeytoken creation failures
                            }
                        }
                        const continueWithCount = () => {
                            db.get("SELECT COUNT(*) AS count FROM commissions", (countError, row) => {
                                if (countError)
                                    return reject(countError);
                                if (row.count === 0) {
                                    const sample = [
                                        {
                                            clientName: "María López",
                                            description: "Landing page corporativa + email marketing.",
                                            price: 950,
                                            dueDate: new Date(new Date().setDate(new Date().getDate() + 7)).toISOString().slice(0, 10),
                                            status: "Pendiente",
                                        },
                                        {
                                            clientName: "Agencia Nova",
                                            description: "Optimización SEO y auditoría técnica.",
                                            price: 650,
                                            dueDate: new Date(new Date().setDate(new Date().getDate() + 3)).toISOString().slice(0, 10),
                                            status: "En Proceso",
                                        },
                                    ];
                                    const insert = db.prepare(`INSERT INTO commissions (id, clientName, description, price, dueDate, status, createdAt, userId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
                                    sample.forEach((commission) => {
                                        const id = crypto.randomUUID();
                                        const createdAt = new Date().toISOString();
                                        insert.run(id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt, null);
                                    });
                                    insert.finalize((finalizeError) => {
                                        if (finalizeError)
                                            return reject(finalizeError);
                                        resolve();
                                    });
                                }
                                else {
                                    resolve();
                                }
                            });
                        };
                        db.all(`PRAGMA table_info(commissions)`, (pragmaError, rows) => {
                            if (pragmaError)
                                return reject(pragmaError);
                            const hasUserId = rows.some((row) => row.name === "userId");
                            if (!hasUserId) {
                                db.run(`ALTER TABLE commissions ADD COLUMN userId TEXT`, (alterError) => {
                                    if (alterError)
                                        return reject(alterError);
                                    continueWithCount();
                                });
                            }
                            else {
                                continueWithCount();
                            }
                        });
                    });
                });
            });
        });
    });
});
export const getCommissions = (userId) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM commissions WHERE userId = ? ORDER BY dueDate ASC`, [userId], (error, rows) => {
        if (error)
            return reject(error);
        resolve(rows.map(mapRowToCommission));
    });
});
export const getCommissionById = (id, userId) => new Promise((resolve, reject) => {
    db.get(`SELECT * FROM commissions WHERE id = ? AND userId = ?`, [id, userId], (error, row) => {
        if (error)
            return reject(error);
        if (!row)
            return resolve(null);
        resolve(mapRowToCommission(row));
    });
});
export const createCommission = async (data, userId) => {
    const commission = sanitizeCommissionInput(data);
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    return executeTransaction(() => new Promise((resolve, reject) => {
        db.run(`INSERT INTO commissions (id, clientName, description, price, dueDate, status, createdAt, userId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt, userId], function (error) {
            if (error)
                return reject(error);
            resolve({ id, createdAt, ...commission });
        });
    }));
};
export const updateCommission = async (id, data, userId) => {
    const commission = sanitizeCommissionInput(data);
    const existing = await getCommissionById(id, userId);
    if (!existing)
        return null;
    return new Promise((resolve, reject) => {
        db.run(`UPDATE commissions SET clientName = ?, description = ?, price = ?, dueDate = ? WHERE id = ? AND userId = ?`, [commission.clientName, commission.description, commission.price, commission.dueDate, id, userId], function (error) {
            if (error)
                return reject(error);
            if (this.changes === 0)
                return resolve(null);
            resolve({ ...existing, ...commission, status: existing.status });
        });
    });
};
export const deleteCommission = (id, userId) => new Promise((resolve, reject) => {
    db.run(`DELETE FROM commissions WHERE id = ? AND userId = ?`, [id, userId], function (error) {
        if (error)
            return reject(error);
        resolve(this.changes > 0);
    });
});
export const cycleCommissionStatus = async (id, userId) => {
    const existing = await getCommissionById(id, userId);
    if (!existing)
        return null;
    const nextStatus = existing.status === "Pendiente" ? "En Proceso" : existing.status === "En Proceso" ? "Entregado" : "Pendiente";
    return new Promise((resolve, reject) => {
        db.run(`UPDATE commissions SET status = ? WHERE id = ? AND userId = ?`, [nextStatus, id, userId], function (error) {
            if (error)
                return reject(error);
            if (this.changes === 0)
                return resolve(null);
            resolve({ ...existing, status: nextStatus });
        });
    });
};
const mapRowToUser = (row) => ({
    id: String(row.id),
    username: String(row.username),
    passwordHash: String(row.passwordHash),
    salt: String(row.salt),
    createdAt: String(row.createdAt),
});
export const getUserByUsername = (username) => new Promise((resolve, reject) => {
    db.get(`SELECT * FROM users WHERE username = ?`, [username], (error, row) => {
        if (error)
            return reject(error);
        if (!row)
            return resolve(null);
        resolve(mapRowToUser(row));
    });
});
export const createUser = async (username, password) => {
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = (await scryptAsync(password, salt, 64));
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    return executeTransaction(() => new Promise((resolve, reject) => {
        db.run(`INSERT INTO users (id, username, passwordHash, salt, createdAt) VALUES (?, ?, ?, ?, ?)`, [id, username, passwordHash.toString("hex"), salt, createdAt], function (error) {
            if (error)
                return reject(error);
            resolve(id);
        });
    }));
};
export const createAuditLog = (userId, eventType, details) => {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const detailsText = details ? JSON.stringify(details) : null;
    return new Promise((resolve, reject) => {
        db.run(`INSERT INTO audit_logs (id, userId, eventType, details, createdAt) VALUES (?, ?, ?, ?, ?)`, [id, userId, eventType, detailsText, createdAt], function (error) {
            if (error)
                return reject(error);
            resolve();
        });
    });
};
