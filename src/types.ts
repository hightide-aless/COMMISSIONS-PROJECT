export type CommissionStatus = "Pendiente" | "En Proceso" | "Entregado";

export interface Commission {
  id: string;
  clientName: string;
  description: string;
  price: number;
  dueDate: string;
  status: CommissionStatus;
  createdAt: string;
}

export interface CommissionSummary {
  totalIncome: number;
  activeOrders: number;
  nextDelivery: string;
}
