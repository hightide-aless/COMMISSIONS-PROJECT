import type { Commission, CommissionStatus } from "./types";

const STORAGE_KEY = "commissionflow_commissions";

const loadCommissions = (): Commission[] => {
  const json = localStorage.getItem(STORAGE_KEY);
  if (!json) return [];

  try {
    const parsed = JSON.parse(json) as Commission[];
    return parsed.map((item) => ({
      ...item,
      price: Number(item.price),
      dueDate: item.dueDate,
    }));
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return [];
  }
};

const saveCommissions = (commissions: Commission[]): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(commissions));
};

const createCommission = (commission: Omit<Commission, "id" | "createdAt">): Commission => {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...commission,
  };
};

const initialCommissions = (): Commission[] => [
  createCommission({
    clientName: "María López",
    description: "Landing page corporativa + email marketing.",
    price: 950,
    dueDate: new Date(new Date().setDate(new Date().getDate() + 7)).toISOString().slice(0, 10),
    status: "Pendiente",
  }),
  createCommission({
    clientName: "Agencia Nova",
    description: "Optimización SEO y auditoría técnica.",
    price: 650,
    dueDate: new Date(new Date().setDate(new Date().getDate() + 3)).toISOString().slice(0, 10),
    status: "En Proceso",
  }),
];

const dom = {
  metricTotalIncome: document.getElementById("metric-total-income") as HTMLElement,
  metricActiveOrders: document.getElementById("metric-active-orders") as HTMLElement,
  metricNextDelivery: document.getElementById("metric-next-delivery") as HTMLElement,
  commissionTableBody: document.getElementById("commission-table-body") as HTMLTableSectionElement,
  newCommissionBtn: document.getElementById("new-commission-btn") as HTMLButtonElement,
  modal: document.getElementById("commission-modal") as HTMLElement,
  modalTitle: document.getElementById("modal-title") as HTMLElement,
  form: document.getElementById("commission-form") as HTMLFormElement,
  commissionId: document.getElementById("commission-id") as HTMLInputElement,
  clientName: document.getElementById("client-name") as HTMLInputElement,
  description: document.getElementById("description") as HTMLTextAreaElement,
  price: document.getElementById("price") as HTMLInputElement,
  dueDate: document.getElementById("due-date") as HTMLInputElement,
  cancelBtn: document.getElementById("cancel-btn") as HTMLButtonElement,
  confirmModal: document.getElementById("confirm-modal") as HTMLElement,
  confirmMessage: document.getElementById("confirm-message") as HTMLElement,
  confirmCancelBtn: document.getElementById("confirm-cancel-btn") as HTMLButtonElement,
  confirmDeleteBtn: document.getElementById("confirm-delete-btn") as HTMLButtonElement,
};

const state = {
  commissions: [] as Commission[],
  editingId: "",
  commissionToDelete: "",
};

const getSummary = (commissions: Commission[]) => {
  const totalIncome = commissions.reduce((sum, commission) => sum + commission.price, 0);
  const activeOrders = commissions.filter((commission) => commission.status !== "Entregado").length;
  const futureActive = commissions
    .filter((commission) => commission.status !== "Entregado")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    totalIncome,
    activeOrders,
    nextDelivery: futureActive.length > 0 ? futureActive[0].dueDate : "--",
  };
};

const formatCurrency = (value: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD" }).format(value);

const createStatusPill = (status: CommissionStatus) => {
  const span = document.createElement("span");
  span.textContent = status;
  span.className = `status-pill ${status === "Pendiente" ? "status-pendiente" : status === "En Proceso" ? "status-proceso" : "status-entregado"}`;
  return span;
};

const renderDashboard = () => {
  const summary = getSummary(state.commissions);
  dom.metricTotalIncome.textContent = formatCurrency(summary.totalIncome);
  dom.metricActiveOrders.textContent = String(summary.activeOrders);
  dom.metricNextDelivery.textContent = summary.nextDelivery;
};

const renderTable = () => {
  dom.commissionTableBody.innerHTML = "";

  state.commissions.forEach((commission) => {
    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${commission.clientName}</td>
      <td>${commission.description}</td>
      <td>${formatCurrency(commission.price)}</td>
      <td>${commission.dueDate}</td>
      <td></td>
      <td></td>
    `;

    const statusCell = row.querySelector("td:nth-child(5)") as HTMLTableCellElement;
    statusCell.appendChild(createStatusPill(commission.status));

    const actionsCell = row.querySelector("td:nth-child(6)") as HTMLTableCellElement;
    const changeBtn = document.createElement("button");
    changeBtn.className = "small-btn";
    changeBtn.textContent = commission.status === "Entregado" ? "Reabrir" : "Siguiente estado";
    changeBtn.addEventListener("click", () => updateCommissionStatus(commission.id));

    const editBtn = document.createElement("button");
    editBtn.className = "small-btn";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => openEditModal(commission.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "small-btn";
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", () => deleteCommission(commission.id));

    actionsCell.append(changeBtn, editBtn, deleteBtn);
    dom.commissionTableBody.appendChild(row);
  });
};

const saveState = () => {
  saveCommissions(state.commissions);
  renderDashboard();
  renderTable();
};

const openModal = (isEdit = false) => {
  dom.modal.classList.remove("hidden");
  dom.modalTitle.textContent = isEdit ? "Editar Comisión" : "Nueva Comisión";
};

const closeModal = () => {
  dom.modal.classList.add("hidden");
  state.editingId = "";
  dom.form.reset();
  dom.commissionId.value = "";
};

const showConfirmModal = (message: string, onConfirm: () => void) => {
  dom.confirmMessage.textContent = message;
  dom.confirmModal.classList.remove("hidden");
  const handleConfirm = () => {
    onConfirm();
    hideConfirmModal();
  };
  const handleCancel = () => {
    hideConfirmModal();
  };
  dom.confirmDeleteBtn.addEventListener("click", handleConfirm, { once: true });
  dom.confirmCancelBtn.addEventListener("click", handleCancel, { once: true });
};

const hideConfirmModal = () => {
  dom.confirmModal.classList.add("hidden");
};

const validateForm = (): boolean => {
  const name = dom.clientName.value.trim();
  const description = dom.description.value.trim();
  const price = Number(dom.price.value);
  const dueDate = dom.dueDate.value;

  if (!name || !description || !dueDate || Number.isNaN(price) || price < 0) {
    return false;
  }

  return true;
};

const fillForm = (commission: Commission) => {
  dom.commissionId.value = commission.id;
  dom.clientName.value = commission.clientName;
  dom.description.value = commission.description;
  dom.price.value = String(commission.price);
  dom.dueDate.value = commission.dueDate;
};

const openEditModal = (id: string) => {
  const commission = state.commissions.find((item) => item.id === id);
  if (!commission) return;
  state.editingId = id;
  fillForm(commission);
  openModal(true);
};

const addOrUpdateCommission = () => {
  if (!validateForm()) {
    alert("Completa todos los campos con valores válidos antes de guardar.");
    return;
  }

  const commissionData = {
    clientName: dom.clientName.value.trim(),
    description: dom.description.value.trim(),
    price: Number(dom.price.value),
    dueDate: dom.dueDate.value,
    status: "Pendiente" as CommissionStatus,
  };

  if (state.editingId) {
    state.commissions = state.commissions.map((commission) =>
      commission.id === state.editingId
        ? { ...commission, ...commissionData, status: commission.status }
        : commission,
    );
  } else {
    state.commissions = [...state.commissions, createCommission(commissionData)];
  }

  saveState();
  closeModal();
};

const deleteCommission = (id: string) => {
  showConfirmModal("¿Eliminar esta comisión?\nEsta acción no se puede deshacer.", () => {
    state.commissions = state.commissions.filter((commission) => commission.id !== id);
    saveState();
  });
};

const nextStatus = (status: CommissionStatus): CommissionStatus => {
  if (status === "Pendiente") return "En Proceso";
  if (status === "En Proceso") return "Entregado";
  return "Pendiente";
};

const updateCommissionStatus = (id: string) => {
  state.commissions = state.commissions.map((commission) =>
    commission.id === id
      ? { ...commission, status: commission.status === "Entregado" ? "Pendiente" : nextStatus(commission.status) }
      : commission,
  );
  saveState();
};

const initialize = () => {
  const loaded = loadCommissions();
  state.commissions = loaded.length ? loaded : initialCommissions();
  saveCommissions(state.commissions);

  console.log("Initializing app...");
  console.log("New commission button:", dom.newCommissionBtn);

  dom.newCommissionBtn.addEventListener("click", () => {
    console.log("New commission button clicked");
    openModal(false);
  });
  dom.cancelBtn.addEventListener("click", () => closeModal());
  dom.form.addEventListener("submit", (event) => {
    event.preventDefault();
    addOrUpdateCommission();
  });
  dom.modal.addEventListener("click", (event) => {
    if (event.target === dom.modal) closeModal();
  });
  dom.confirmModal.addEventListener("click", (event) => {
    if (event.target === dom.confirmModal) hideConfirmModal();
  });

  renderDashboard();
  renderTable();
  console.log("App initialized");
};

initialize();
