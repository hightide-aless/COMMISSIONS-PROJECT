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

export const validateCommissionInput = (commission: CommissionInput): boolean => {
  const goodName = commission.clientName.length > 0 && commission.clientName.length <= 120;
  const goodDescription = commission.description.length > 0 && commission.description.length <= 800;
  const goodPrice = !Number.isNaN(commission.price) && commission.price >= 0;
  const goodDate = /^\d{4}-\d{2}-\d{2}$/.test(commission.dueDate) && !Number.isNaN(new Date(commission.dueDate).getTime());
  const goodStatus = VALID_STATUSES.includes(commission.status);

  return goodName && goodDescription && goodPrice && goodDate && goodStatus;
};

export const getNextStatus = (status: CommissionStatus): CommissionStatus => {
  if (status === "Pendiente") return "En Proceso";
  if (status === "En Proceso") return "Entregado";
  return "Pendiente";
};
