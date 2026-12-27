// Numero delle notifiche non lette, aggiornato periodicamente.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as api from "./api.js";
import { useAuth } from "./auth.jsx";

const POLL_INTERVAL_MS = 15_000;

const NotificationsContext = createContext({ unread: 0, refresh: () => {} });

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const data = await api.listNotifications();
      setUnread(data.unread);
    } catch {
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }
    refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [user, refresh]);

  return (
    <NotificationsContext.Provider value={{ unread, refresh }}>{children}</NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
