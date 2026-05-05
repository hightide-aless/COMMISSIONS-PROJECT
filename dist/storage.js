const STORAGE_KEY = "commissionflow_commissions";
export const loadCommissions = () => {
    const json = localStorage.getItem(STORAGE_KEY);
    if (!json)
        return [];
    try {
        const parsed = JSON.parse(json);
        return parsed.map((item) => ({
            ...item,
            price: Number(item.price),
            dueDate: item.dueDate,
        }));
    }
    catch {
        localStorage.removeItem(STORAGE_KEY);
        return [];
    }
};
export const saveCommissions = (commissions) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(commissions));
};
export const createCommission = (commission) => {
    return {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        ...commission,
    };
};
export const initialCommissions = () => [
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
