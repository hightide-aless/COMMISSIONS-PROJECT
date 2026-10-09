import type { Commission, CommissionStatus } from "./types.js";

const API_BASE = "/api";
const AUTH_API = `${API_BASE}/auth`;
const COMMISSIONS_API = `${API_BASE}/commissions`;

const dom = {
   metricTotalIncome: document.getElementById("metric-total-income") as HTMLElement,
  metricActiveOrders: document.getElementById("metric-active-orders") as HTMLElement,
  metricNextDelivery: document.getElementById("metric-next-delivery") as HTMLElement,
  commissionTableBody: document.getElementById("commission-table-body") as HTMLTableSectionElement,
  newCommissionBtn: document.getElementById("new-commission-btn") as HTMLButtonElement,
  logoutBtn: document.getElementById("logout-btn") as HTMLButtonElement,
  appShell: document.getElementById("app-shell") as HTMLElement,
  loginModal: document.getElementById("login-modal") as HTMLElement,
  loginForm: document.getElementById("login-form") as HTMLFormElement,
  loginUsername: document.getElementById("login-username") as HTMLInputElement,
  loginPassword: document.getElementById("login-password") as HTMLInputElement,
  loginError: document.getElementById("login-error") as HTMLElement,
  gotoSignupBtn: document.getElementById("goto-signup-btn") as HTMLButtonElement,
  clientNameHelp: document.getElementById("client-name-help") as HTMLElement,
  descriptionHelp: document.getElementById("description-help") as HTMLElement,
  priceHelp: document.getElementById("price-help") as HTMLElement,
  dueDateHelp: document.getElementById("due-date-help") as HTMLElement,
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
};

const sanitizeText = (value: string): string => {
  const trimmed = value.trim();
  const temp = document.createElement("div");
  temp.textContent = trimmed;
  return temp.textContent || "";
};

const fetchJson = async <T = unknown>(input: RequestInfo, init?: RequestInit): Promise<T> => {
  const response = await fetch(input, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    credentials: "same-origin",
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error || response.statusText || "Request failed");
  }

  return body as T;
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

    const clientCell = document.createElement("td");
    clientCell.textContent = commission.clientName;

    const descriptionCell = document.createElement("td");
    descriptionCell.textContent = commission.description;

    const priceCell = document.createElement("td");
    priceCell.textContent = formatCurrency(commission.price);

    const dueDateCell = document.createElement("td");
    dueDateCell.textContent = commission.dueDate;

    const statusCell = document.createElement("td");
    statusCell.appendChild(createStatusPill(commission.status));

    const actionsCell = document.createElement("td");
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
    row.append(clientCell, descriptionCell, priceCell, dueDateCell, statusCell, actionsCell);
    dom.commissionTableBody.appendChild(row);
  });
};

const renderState = () => {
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

const setFieldError = (el: HTMLElement | HTMLInputElement | HTMLTextAreaElement, helpEl: HTMLElement, message: string) => {
  el.classList.add("invalid");
  helpEl.textContent = message;
};

const clearFieldError = (el: HTMLElement | HTMLInputElement | HTMLTextAreaElement, helpEl: HTMLElement) => {
  el.classList.remove("invalid");
  helpEl.textContent = "";
};

const updateDescriptionHelp = () => {
  const max = 400;
  const current = dom.description.value.length;
  dom.descriptionHelp.textContent = `${current}/${max}`;
  if (current > max) {
    dom.description.classList.add("invalid");
  } else {
    dom.description.classList.remove("invalid");
  }
};

const validateForm = (): boolean => {
  let ok = true;

  // clear previous
  clearFieldError(dom.clientName, dom.clientNameHelp);
  clearFieldError(dom.description, dom.descriptionHelp);
  clearFieldError(dom.price, dom.priceHelp);
  clearFieldError(dom.dueDate, dom.dueDateHelp);

  const name = sanitizeText(dom.clientName.value);
  const description = sanitizeText(dom.description.value);
  const price = Number(dom.price.value);
  const dueDate = dom.dueDate.value;

  if (!name) {
    setFieldError(dom.clientName, dom.clientNameHelp, "Requerido — máximo 50 caracteres.");
    ok = false;
  } else if (name.length > 50) {
    setFieldError(dom.clientName, dom.clientNameHelp, "Muy largo — máximo 50 caracteres.");
    ok = false;
  }

  if (!description) {
    setFieldError(dom.description, dom.descriptionHelp, "Requerido — máximo 150 caracteres.");
    ok = false;
  } else if (description.length > 150) {
    setFieldError(dom.description, dom.descriptionHelp, "Muy largo — máximo 150 caracteres.");
    ok = false;
  }

  if (Number.isNaN(price) || price < 0) {
    setFieldError(dom.price, dom.priceHelp, "Introduce un precio válido (>= 0).");
    ok = false;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(new Date(dueDate).getTime())) {
    setFieldError(dom.dueDate, dom.dueDateHelp, "Introduce una fecha válida (AAAA-MM-DD).");
    ok = false;
  } else {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);

    if (due <= today) {
      setFieldError(dom.dueDate, dom.dueDateHelp, "La fecha debe ser posterior a hoy.");
      ok = false;
    }
  }

  updateDescriptionHelp();

  return ok;
};

const fillForm = (commission: Commission) => {
  dom.commissionId.value = commission.id;
  dom.clientName.value = commission.clientName;
  dom.description.value = commission.description;
  dom.price.value = String(commission.price);
  dom.dueDate.value = commission.dueDate;
};

const renderAuth = (authenticated: boolean) => {
  dom.loginModal.classList.toggle("hidden", authenticated);
  dom.appShell.classList.toggle("hidden", !authenticated);
  dom.logoutBtn.classList.toggle("hidden", !authenticated);
  dom.newCommissionBtn.disabled = !authenticated;
};

const loadCommissionsFromServer = async () => {
  state.commissions = await fetchJson<Commission[]>(COMMISSIONS_API);
  renderState();
};

const checkAuthStatus = async () => {
  const response = await fetchJson<{ authenticated: boolean }>(`${AUTH_API}/status`, {
    method: "GET",
  });

  renderAuth(response.authenticated);
  if (response.authenticated) {
    await loadCommissionsFromServer();
  }
};

const handleLogin = async (event: Event) => {
  event.preventDefault();

  try {
    await fetchJson<{ authenticated: boolean }>(`${AUTH_API}/login`, {
      method: "POST",
      body: JSON.stringify({
        username: dom.loginUsername.value.trim(),
        password: dom.loginPassword.value,
      }),
    });

    dom.loginError.textContent = "";
    dom.loginForm.reset();
    renderAuth(true);
    await loadCommissionsFromServer();
  } catch (error) {
    dom.loginError.textContent = String(error instanceof Error ? error.message : "Error de autenticación");
  }
};

const handleLogout = async () => {
  try {
    await fetchJson(`${AUTH_API}/logout`, { method: "POST" });
  } catch {
    // ignore logout failure and reset client state
  }

  renderAuth(false);
  dom.loginForm.reset();
  dom.loginError.textContent = "";
  state.commissions = [];
  renderState();
};

const openEditModal = (id: string) => {
  const commission = state.commissions.find((item) => item.id === id);
  if (!commission) return;

  state.editingId = id;
  fillForm(commission);
  openModal(true);
};

const addOrUpdateCommission = async () => {
  if (!validateForm()) {
    alert("Completa todos los campos con valores válidos antes de guardar.");
    return;
  }

  const commissionData = {
    clientName: sanitizeText(dom.clientName.value),
    description: sanitizeText(dom.description.value),
    price: Number(dom.price.value),
    dueDate: dom.dueDate.value,
    status: "Pendiente" as CommissionStatus,
  };

  try {
    if (state.editingId) {
      await fetchJson(`${COMMISSIONS_API}/${state.editingId}`, {
        method: "PUT",
        body: JSON.stringify(commissionData),
      });
    } else {
      await fetchJson(COMMISSIONS_API, {
        method: "POST",
        body: JSON.stringify(commissionData),
      });
    }

    await loadCommissionsFromServer();
    closeModal();
  } catch (error) {
    alert(String(error instanceof Error ? error.message : "No se pudo guardar la comisión."));
  }
};

const deleteCommission = (id: string) => {
  showConfirmModal("¿Eliminar esta comisión?\nEsta acción no se puede deshacer.", async () => {
    try {
      await fetchJson(`${COMMISSIONS_API}/${id}`, { method: "DELETE" });
      await loadCommissionsFromServer();
    } catch (error) {
      alert(String(error instanceof Error ? error.message : "No se pudo eliminar la comisión."));
    }
  });
};

const updateCommissionStatus = async (id: string) => {
  try {
    await fetchJson(`${COMMISSIONS_API}/${id}/status`, { method: "PATCH" });
    await loadCommissionsFromServer();
  } catch (error) {
    alert(String(error instanceof Error ? error.message : "No se pudo actualizar el estado."));
  }
};

const initialize = () => {
  let overlayPointerDown = false;

  dom.newCommissionBtn.addEventListener("click", () => openModal(false));
  dom.cancelBtn.addEventListener("click", () => closeModal());
  dom.form.addEventListener("submit", (event) => {
    event.preventDefault();
    addOrUpdateCommission();
  });
  dom.modal.addEventListener("pointerdown", (event) => {
    overlayPointerDown = event.target === dom.modal;
  });
  dom.modal.addEventListener("click", (event) => {
    if (overlayPointerDown && event.target === dom.modal) {
      closeModal();
    }
    overlayPointerDown = false;
  });
  dom.confirmModal.addEventListener("click", (event) => {
    if (event.target === dom.confirmModal) hideConfirmModal();
  });
  dom.loginForm.addEventListener("submit", handleLogin);
  dom.gotoSignupBtn.addEventListener("click", () => {
    window.location.href = "/signup.html";
  });
  dom.logoutBtn.addEventListener("click", handleLogout);

  // live helpers and input-clearing for validation
  dom.description.addEventListener("input", updateDescriptionHelp);
  dom.clientName.addEventListener("input", () => clearFieldError(dom.clientName, dom.clientNameHelp));
  dom.price.addEventListener("input", () => clearFieldError(dom.price, dom.priceHelp));
  dom.dueDate.addEventListener("input", () => clearFieldError(dom.dueDate, dom.dueDateHelp));

  checkAuthStatus().catch(() => {
    renderAuth(false);
  });
};

initialize();
