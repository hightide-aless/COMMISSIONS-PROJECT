const API_BASE = "/api";
const AUTH_API = `${API_BASE}/auth`;
const COMMISSIONS_API = `${API_BASE}/commissions`;
const dom = {
    metricTotalIncome: document.getElementById("metric-total-income"),
    metricActiveOrders: document.getElementById("metric-active-orders"),
    metricNextDelivery: document.getElementById("metric-next-delivery"),
    commissionTableBody: document.getElementById("commission-table-body"),
    newCommissionBtn: document.getElementById("new-commission-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    appShell: document.getElementById("app-shell"),
    loginModal: document.getElementById("login-modal"),
    loginForm: document.getElementById("login-form"),
    loginUsername: document.getElementById("login-username"),
    loginPassword: document.getElementById("login-password"),
    loginError: document.getElementById("login-error"),
    gotoSignupBtn: document.getElementById("goto-signup-btn"),
    clientNameHelp: document.getElementById("client-name-help"),
    descriptionHelp: document.getElementById("description-help"),
    priceHelp: document.getElementById("price-help"),
    dueDateHelp: document.getElementById("due-date-help"),
    modal: document.getElementById("commission-modal"),
    modalTitle: document.getElementById("modal-title"),
    form: document.getElementById("commission-form"),
    commissionId: document.getElementById("commission-id"),
    clientName: document.getElementById("client-name"),
    description: document.getElementById("description"),
    price: document.getElementById("price"),
    dueDate: document.getElementById("due-date"),
    cancelBtn: document.getElementById("cancel-btn"),
    confirmModal: document.getElementById("confirm-modal"),
    confirmMessage: document.getElementById("confirm-message"),
    confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
    confirmDeleteBtn: document.getElementById("confirm-delete-btn"),
};
const state = {
    commissions: [],
    editingId: "",
};
const sanitizeText = (value) => {
    const trimmed = value.trim();
    const temp = document.createElement("div");
    temp.textContent = trimmed;
    return temp.textContent || "";
};
const fetchJson = async (input, init) => {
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
    return body;
};
const getSummary = (commissions) => {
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
const formatCurrency = (value) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD" }).format(value);
const createStatusPill = (status) => {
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
const showConfirmModal = (message, onConfirm) => {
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
const setFieldError = (el, helpEl, message) => {
    el.classList.add("invalid");
    helpEl.textContent = message;
};
const clearFieldError = (el, helpEl) => {
    el.classList.remove("invalid");
    helpEl.textContent = "";
};
const updateDescriptionHelp = () => {
    const max = 400;
    const current = dom.description.value.length;
    dom.descriptionHelp.textContent = `${current}/${max}`;
    if (current > max) {
        dom.description.classList.add("invalid");
    }
    else {
        dom.description.classList.remove("invalid");
    }
};
const validateForm = () => {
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
    }
    else if (name.length > 50) {
        setFieldError(dom.clientName, dom.clientNameHelp, "Muy largo — máximo 50 caracteres.");
        ok = false;
    }
    if (!description) {
        setFieldError(dom.description, dom.descriptionHelp, "Requerido — máximo 150 caracteres.");
        ok = false;
    }
    else if (description.length > 150) {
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
    }
    else {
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
const fillForm = (commission) => {
    dom.commissionId.value = commission.id;
    dom.clientName.value = commission.clientName;
    dom.description.value = commission.description;
    dom.price.value = String(commission.price);
    dom.dueDate.value = commission.dueDate;
};
const renderAuth = (authenticated) => {
    dom.loginModal.classList.toggle("hidden", authenticated);
    dom.appShell.classList.toggle("hidden", !authenticated);
    dom.logoutBtn.classList.toggle("hidden", !authenticated);
    dom.newCommissionBtn.disabled = !authenticated;
};
const loadCommissionsFromServer = async () => {
    state.commissions = await fetchJson(COMMISSIONS_API);
    renderState();
};
const checkAuthStatus = async () => {
    const response = await fetchJson(`${AUTH_API}/status`, {
        method: "GET",
    });
    renderAuth(response.authenticated);
    if (response.authenticated) {
        await loadCommissionsFromServer();
    }
};
const handleLogin = async (event) => {
    event.preventDefault();
    try {
        await fetchJson(`${AUTH_API}/login`, {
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
    }
    catch (error) {
        dom.loginError.textContent = String(error instanceof Error ? error.message : "Error de autenticación");
    }
};
const handleLogout = async () => {
    try {
        await fetchJson(`${AUTH_API}/logout`, { method: "POST" });
    }
    catch {
        // ignore logout failure and reset client state
    }
    renderAuth(false);
    dom.loginForm.reset();
    dom.loginError.textContent = "";
    state.commissions = [];
    renderState();
};
const openEditModal = (id) => {
    const commission = state.commissions.find((item) => item.id === id);
    if (!commission)
        return;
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
        status: "Pendiente",
    };
    try {
        if (state.editingId) {
            await fetchJson(`${COMMISSIONS_API}/${state.editingId}`, {
                method: "PUT",
                body: JSON.stringify(commissionData),
            });
        }
        else {
            await fetchJson(COMMISSIONS_API, {
                method: "POST",
                body: JSON.stringify(commissionData),
            });
        }
        await loadCommissionsFromServer();
        closeModal();
    }
    catch (error) {
        alert(String(error instanceof Error ? error.message : "No se pudo guardar la comisión."));
    }
};
const deleteCommission = (id) => {
    showConfirmModal("¿Eliminar esta comisión?\nEsta acción no se puede deshacer.", async () => {
        try {
            await fetchJson(`${COMMISSIONS_API}/${id}`, { method: "DELETE" });
            await loadCommissionsFromServer();
        }
        catch (error) {
            alert(String(error instanceof Error ? error.message : "No se pudo eliminar la comisión."));
        }
    });
};
const updateCommissionStatus = async (id) => {
    try {
        await fetchJson(`${COMMISSIONS_API}/${id}/status`, { method: "PATCH" });
        await loadCommissionsFromServer();
    }
    catch (error) {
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
        if (event.target === dom.confirmModal)
            hideConfirmModal();
    });
    dom.loginForm.addEventListener("submit", handleLogin);
    dom.gotoSignupBtn.addEventListener("click", () => {
        window.location.href = "signup.html";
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
export {};
