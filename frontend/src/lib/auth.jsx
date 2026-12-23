// Stato del login condiviso tra le pagine.
import { createContext, useContext, useEffect, useState } from "react";
import * as api from "./api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!api.getToken()) {
      setLoading(false);
      return;
    }
    api
      .getMe()
      .then(({ user: me }) => setUser(me))
      .catch(() => api.setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const value = {
    user,
    loading,

    async login(fields) {
      const result = await api.login(fields);
      api.setToken(result.token);
      setUser(result.user);
    },

    async register(fields) {
      const result = await api.register(fields);
      api.setToken(result.token);
      setUser(result.user);
    },

    logout() {
      api.setToken(null);
      setUser(null);
    },

    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
