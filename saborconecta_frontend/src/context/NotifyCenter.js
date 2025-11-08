import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import NotificationToast from "../components/NotificationToast";

const NotifyContext = createContext(undefined);

let _idSeq = 1;
const genId = () => `ntf_${Date.now()}_${_idSeq++}`;

/**
 * Tipos: success | error | info | warning
 * options:
 *  - duration (ms) -> 0 torna persistente (só fecha manualmente)
 *  - dedupeKey -> evita duplicar toasts iguais enquanto um idêntico está aberto
 *  - action: { label, onClick } -> botão no toast
 *  - replaceKey -> se existir toast com essa key, atualiza em vez de criar outro
 */
export function NotifyProvider({ children, maxStack = 5, position = "top-right" }) {
  const [items, setItems] = useState([]);
  const openKeys = useRef(new Set());

  const close = useCallback((id) => {
    setItems((arr) => arr.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message, type = "info", options = {}) => {
    const {
      duration = 3000,
      dedupeKey,
      replaceKey,
      action,
      id: forcedId,
    } = options || {};

    // de-dupe simples
    if (dedupeKey && openKeys.current.has(dedupeKey)) return null;

    setItems((arr) => {
      // replace
      if (replaceKey) {
        const idx = arr.findIndex((x) => x.replaceKey === replaceKey);
        if (idx >= 0) {
          const updated = [...arr];
          updated[idx] = { ...updated[idx], message, type, duration, action };
          return updated;
        }
      }

      const id = forcedId || genId();
      const next = [
        ...arr,
        { id, message, type, duration, dedupeKey, replaceKey, action },
      ];

      // limitar stack
      const sliced = next.slice(-maxStack);
      if (dedupeKey) openKeys.current.add(dedupeKey);
      return sliced;
    });

    // retorna função para fechar manualmente
    return () => {
      setItems((arr) => arr.filter((t) => t.message !== message || t.type !== type));
      if (dedupeKey) openKeys.current.delete(dedupeKey);
    };
  }, [maxStack]);

  const handleClose = useCallback((id, dedupeKey) => {
    if (dedupeKey) openKeys.current.delete(dedupeKey);
    close(id);
  }, [close]);

  const value = useMemo(() => ({ notify, close }), [notify, close]);

  return (
    <NotifyContext.Provider value={value}>
      {children}

      {/* portal simples: lista/posição */}
      <div className={`toast-viewport ${position}`}>
        {items.map((t) => (
          <NotificationToast
            key={t.id}
            id={t.id}
            message={t.message}
            type={t.type}
            duration={t.duration}
            action={t.action}
            onClose={() => handleClose(t.id, t.dedupeKey)}
          />
        ))}
      </div>
    </NotifyContext.Provider>
  );
}

export const useNotify = () => {
  const ctx = useContext(NotifyContext);
  if (!ctx) throw new Error("useNotify must be used within <NotifyProvider>");
  return ctx;
};
