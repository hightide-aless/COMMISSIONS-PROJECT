import { getPasswordRequirements, validatePassword } from "./validation.js";

const dom = {
  username: document.getElementById("signup-username") as HTMLInputElement,
  password: document.getElementById("signup-password") as HTMLInputElement,
  confirm: document.getElementById("signup-confirm") as HTMLInputElement,
  usernameHelp: document.getElementById("signup-username-help") as HTMLElement,
  passwordHelp: document.getElementById("signup-password-help") as HTMLElement,
  confirmHelp: document.getElementById("signup-confirm-help") as HTMLElement,
  passwordRequirementLength: document.getElementById("password-requirement-length") as HTMLLIElement,
  passwordRequirementCommon: document.getElementById("password-requirement-common") as HTMLLIElement,
  passwordRequirementRepeated: document.getElementById("password-requirement-repeated") as HTMLLIElement,
  passwordRequirementSequence: document.getElementById("password-requirement-sequence") as HTMLLIElement,
  errorMessage: document.getElementById("signup-error") as HTMLElement,
  backBtn: document.getElementById("back-to-login") as HTMLButtonElement,
  submitBtn: document.getElementById("signup-submit") as HTMLButtonElement,
  form: document.getElementById("signup-form") as HTMLFormElement,
};

const sanitizeText = (value: string): string => {
  const trimmed = value.trim();
  const temp = document.createElement("div");
  temp.textContent = trimmed;
  return temp.textContent || "";
};

const clearFieldError = (input: HTMLInputElement, help: HTMLElement) => {
  input.classList.remove("invalid");
  help.textContent = "";
};

const setFieldError = (input: HTMLInputElement, help: HTMLElement, message: string) => {
  input.classList.add("invalid");
  help.textContent = message;
};

const updatePasswordRequirements = () => {
  const requirements = getPasswordRequirements(dom.password.value);
  dom.passwordRequirementLength.classList.toggle("met", requirements.minLength);
  dom.passwordRequirementCommon.classList.toggle("met", requirements.notCommon);
  dom.passwordRequirementRepeated.classList.toggle("met", requirements.notRepeatedCharacter);
  dom.passwordRequirementSequence.classList.toggle("met", requirements.noEasySequence);
  dom.submitBtn.disabled = !Object.values(requirements).every(Boolean);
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

const validateForm = (): boolean => {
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

  if (!validatePassword(password)) {
    setFieldError(dom.password, dom.passwordHelp, "Usa al menos 12 caracteres y evita contraseñas comunes o fáciles de adivinar.");
    valid = false;
  }

  if (confirm !== password) {
    setFieldError(dom.confirm, dom.confirmHelp, "Las contraseñas no coinciden.");
    valid = false;
  }

  return valid;
};

const handleSignup = async (event: Event) => {
  event.preventDefault();

  if (!validateForm()) {
    return;
  }

  try {
    await fetchJson<{ authenticated: boolean }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        username: sanitizeText(dom.username.value),
        password: dom.password.value,
      }),
    });
    window.location.href = "/index.html";
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo crear la cuenta.";
    dom.errorMessage.textContent = message;
  }
};

const initialize = () => {
  dom.password.addEventListener("input", updatePasswordRequirements);
  updatePasswordRequirements();
  dom.form.addEventListener("submit", handleSignup);
  dom.backBtn.addEventListener("click", () => {
    window.location.href = "/index.html";
  });
};

initialize();
