import sqlite3 from "sqlite3";
import path from "path";
import fs from "fs";
import { sanitizeCommissionInput } from "./validation.js";
const dataFolder = path.resolve(process.cwd(), "data");
fs.mkdirSync(dataFolder, { recursive: true });
const dbPath = path.join(dataFolder, "flujopro.db");
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);
const mapRowToCommission = (row) => ({
    id: String(row.id),
    clientName: String(row.clientName),
    description: String(row.description),
    price: Number(row.price),
    dueDate: String(row.dueDate),
    status: row.status,
    createdAt: String(row.createdAt),
});
export const initDatabase = () => new Promise((resolve, reject) => {
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS commissions (
          id TEXT PRIMARY KEY,
          clientName TEXT NOT NULL,
          description TEXT NOT NULL,
          price REAL NOT NULL,
          dueDate TEXT NOT NULL,
          status TEXT NOT NULL,
          createdAt TEXT NOT NULL
        )`, (error) => {
            if (error)
                return reject(error);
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
                    const insert = db.prepare(`INSERT INTO commissions (id, clientName, description, price, dueDate, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`);
                    sample.forEach((commission) => {
                        const id = crypto.randomUUID();
                        const createdAt = new Date().toISOString();
                        insert.run(id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt);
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
        });
    });
});
export const getCommissions = () => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM commissions ORDER BY dueDate ASC`, (error, rows) => {
        if (error)
            return reject(error);
        resolve(rows.map(mapRowToCommission));
    });
});
export const getCommissionById = (id) => new Promise((resolve, reject) => {
    db.get(`SELECT * FROM commissions WHERE id = ?`, [id], (error, row) => {
        if (error)
            return reject(error);
        if (!row)
            return resolve(null);
        resolve(mapRowToCommission(row));
    });
});
export const createCommission = async (data) => {
    const commission = sanitizeCommissionInput(data);
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    return new Promise((resolve, reject) => {
        db.run(`INSERT INTO commissions (id, clientName, description, price, dueDate, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`, [id, commission.clientName, commission.description, commission.price, commission.dueDate, commission.status, createdAt], function (error) {
            if (error)
                return reject(error);
            resolve({ id, createdAt, ...commission });
        });
    });
};
export const updateCommission = async (id, data) => {
    const commission = sanitizeCommissionInput(data);
    const existing = await getCommissionById(id);
    if (!existing)
        return null;
    return new Promise((resolve, reject) => {
        db.run(`UPDATE commissions SET clientName = ?, description = ?, price = ?, dueDate = ? WHERE id = ?`, [commission.clientName, commission.description, commission.price, commission.dueDate, id], function (error) {
            if (error)
                return reject(error);
            if (this.changes === 0)
                return resolve(null);
            resolve({ ...existing, ...commission, status: existing.status });
        });
    });
};
export const deleteCommission = (id) => new Promise((resolve, reject) => {
    db.run(`DELETE FROM commissions WHERE id = ?`, [id], function (error) {
        if (error)
            return reject(error);
        resolve(this.changes > 0);
    });
});
export const cycleCommissionStatus = async (id) => {
    const existing = await getCommissionById(id);
    if (!existing)
        return null;
    const nextStatus = existing.status === "Pendiente" ? "En Proceso" : existing.status === "En Proceso" ? "Entregado" : "Pendiente";
    return new Promise((resolve, reject) => {
        db.run(`UPDATE commissions SET status = ? WHERE id = ?`, [nextStatus, id], function (error) {
            if (error)
                return reject(error);
            if (this.changes === 0)
                return resolve(null);
            resolve({ ...existing, status: nextStatus });
        });
    });
};
