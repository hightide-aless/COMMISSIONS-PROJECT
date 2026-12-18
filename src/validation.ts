import type { Commission, CommissionStatus } from "./types.js";

const VALID_STATUSES: CommissionStatus[] = ["Pendiente", "En Proceso", "Entregado"];

export type CommissionInput = Omit<Commission, "id" | "createdAt">;

export const sanitizeText = (value: string): string => {
  const trimmed = value.trim();
  const temp = document.createElement("div");
  temp.textContent = trimmed;
  return temp.textContent || "";
};

export const sanitizeServerText = (value: string): string => {
  const trimmed = value.trim();
  return trimmed.replace(/<[^>]*>/g, "");
};

const COMMON_WEAK_PASSWORDS = new Set([
  "123456",
  "password",
  "12345678",
  "qwerty",
  "abc123",
  "111111",
  "123456789",
  "12345",
  "password1",
  "1234567",
  "dragon",
  "letmein",
  "monkey",
  "iloveyou",
  "admin",
  "welcome",
  "master",
  "hello",
  "freedom",
  "whatever",
  "qazwsx",
  "trustno1",
  "password123",
  "password123!",
]);

export const getPasswordRequirements = (password: string) => {
  const normalized = String(password ?? "").trim();
  const hasPassword = normalized.length > 0;
  return {
    minLength: normalized.length >= 12,
    notCommon: hasPassword && !COMMON_WEAK_PASSWORDS.has(normalized.toLowerCase()),
    notRepeatedCharacter: hasPassword && !/^(.)\1{3,}$/.test(normalized),
    noEasySequence: hasPassword && !/1234|abcd|qwerty|password/i.test(normalized),
  };
};

export const validatePassword = (password: string): boolean =>
  Object.values(getPasswordRequirements(password)).every(Boolean);

export const sanitizeCommissionInput = (input: unknown): CommissionInput => {
  const payload = input as Record<string, unknown>;
  const clientName = sanitizeServerText(String(payload.clientName ?? ""));
  const description = sanitizeServerText(String(payload.description ?? ""));
  const price = Number(payload.price);
  const dueDate = String(payload.dueDate ?? "");
  const status = String(payload.status ?? "Pendiente") as CommissionStatus;

  return {
    clientName,
    description,
    price,
    dueDate,
    status: VALID_STATUSES.includes(status) ? status : "Pendiente",
  };
};

const isFutureDueDate = (dueDate: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return false;
  }

  const parsedDate = new Date(dueDate);
  if (Number.isNaN(parsedDate.getTime())) {
    return false;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(parsedDate);
  due.setHours(0, 0, 0, 0);

  return due > today;
};

export const validateCommissionInput = (commission: CommissionInput): boolean => {
  const goodName = commission.clientName.length > 0 && commission.clientName.length <= 50;
  const goodDescription = commission.description.length > 0 && commission.description.length <= 800;
  const goodPrice = !Number.isNaN(commission.price) && commission.price >= 0;
  const goodDate = isFutureDueDate(commission.dueDate);
  const goodStatus = VALID_STATUSES.includes(commission.status);

  return goodName && goodDescription && goodPrice && goodDate && goodStatus;
};

export const getNextStatus = (status: CommissionStatus): CommissionStatus => {
  if (status === "Pendiente") return "En Proceso";
  if (status === "En Proceso") return "Entregado";
  return "Pendiente";
};
