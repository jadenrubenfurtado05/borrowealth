import React, { createContext, useCallback, useContext, useState } from "react";

const Ctx = createContext(null);
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((all) => [...all, { id, ...t }]);
    setTimeout(() => dismiss(id), t.kind === "error" ? 9000 : 5000);
  }, [dismiss]);
  return <Ctx.Provider value={{ toasts, toast, dismiss }}>{children}</Ctx.Provider>;
}
