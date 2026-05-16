"use strict";
const dom = {
    username: document.getElementById("signup-username"),
    password: document.getElementById("signup-password"),
    confirm: document.getElementById("signup-confirm"),
    usernameHelp: document.getElementById("signup-username-help"),
    passwordHelp: document.getElementById("signup-password-help"),
    confirmHelp: document.getElementById("signup-confirm-help"),
    errorMessage: document.getElementById("signup-error"),
    backBtn: document.getElementById("back-to-login"),
    form: document.getElementById("signup-form"),
};
const sanitizeText = (value) => {
    const trimmed = value.trim();
    const temp = document.createElement("div");
    temp.textContent = trimmed;
    return temp.textContent || "";
};
const clearFieldError = (input, help) => {
    input.classList.remove("invalid");
    help.textContent = "";
};
const setFieldError = (input, help, message) => {
    input.classList.add("invalid");
    help.textContent = message;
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
const validateForm = () => {
    let valid = true;
    clearFieldError(dom.username, dom.usernameHelp);
    clearFieldError(dom.password, dom.passwordHelp);
    clearFieldError(dom.confirm, dom.confirmHelp);
    dom.errorMessage.textContent = "";
    const username = sanitizeText(dom.username.value);
    const password = dom.password.value;
    const confirm = dom.confirm.value;
    if (username.length < 3 || username.length > 50) {
        setFieldError(dom.username, dom.usernameHelp, "Usuario entre 3 y 50 caracteres.");
        valid = false;
    }
    if (password.length < 8) {
        setFieldError(dom.password, dom.passwordHelp, "Contraseña mínima de 8 caracteres.");
        valid = false;
    }
    if (confirm !== password) {
        setFieldError(dom.confirm, dom.confirmHelp, "Las contraseñas no coinciden.");
        valid = false;
    }
    return valid;
};
const handleSignup = async (event) => {
    event.preventDefault();
    if (!validateForm()) {
        return;
    }
    try {
        await fetchJson("/api/auth/signup", {
            method: "POST",
            body: JSON.stringify({
                username: sanitizeText(dom.username.value),
                password: dom.password.value,
            }),
        });
        window.location.href = "index.html";
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo crear la cuenta.";
        dom.errorMessage.textContent = message;
    }
};
const initialize = () => {
    dom.form.addEventListener("submit", handleSignup);
    dom.backBtn.addEventListener("click", () => {
        window.location.href = "index.html";
    });
};
initialize();
