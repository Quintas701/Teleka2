import React, { createContext, useContext, useMemo, useState } from "react";

const Ctx = createContext(undefined);

export function BadgeProvider({ children }) {
  const [counts, setCounts] = useState({ messages: 0, notifications: 0 });

  const api = useMemo(() => ({
    counts,
    set,
    inc: (key, by = 1) => setCounts((c) => ({ ...c, [key]: Math.max(0, (c[key] || 0) + by) })),
    clear: (key) => setCounts((c) => ({ ...c, [key]: 0 })),
  }), [counts]);

  function set(key, value) {
    setCounts((c) => ({ ...c, [key]: Math.max(0, value || 0) }));
  }

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export const useBadges = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useBadges must be used within <BadgeProvider>");
  return ctx;
};
