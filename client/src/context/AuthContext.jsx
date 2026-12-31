import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  api,
  refreshSession,
  setAccessToken,
  setSessionUser,
} from "../services/api";
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const cache = useQueryClient();
  const currentUser = useRef(null);
  const applyUser = useCallback(
    (next) => {
      const previous = currentUser.current;
      currentUser.current = next;
      if (
        previous &&
        (!next || previous.id !== next.id || previous.role !== next.role)
      )
        cache.clear();
      setUser(next);
    },
    [cache],
  );
  useEffect(() => {
    let active = true;
    refreshSession()
      .then((value) => {
        if (active) applyUser(value);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    const expired = () => {
      applyUser(null);
      cache.clear();
    };
    window.addEventListener("session-expired", expired);
    const refreshed = (event) => applyUser(event.detail);
    window.addEventListener("session-refreshed", refreshed);
    return () => {
      active = false;
      window.removeEventListener("session-expired", expired);
      window.removeEventListener("session-refreshed", refreshed);
    };
  }, [cache, applyUser]);
  async function authenticate(mode, values) {
    const { data } = await api.post(`/auth/${mode}`, values);
    cache.clear();
    setAccessToken(data.accessToken, data.user);
    applyUser(data.user);
    return data.user;
  }
  const [passwordChanges, setPasswordChanges] = useState(0);
  async function confirmEmail(token) {
    const { data } = await api.post("/auth/verification/confirm", { token });
    if (data.user.id === currentUser.current?.id) applyUser(data.user);
  }
  async function changePassword(values) {
    const { data } = await api.patch("/auth/password", values);
    if (currentUser.current?.id !== data.user.id) return;
    setAccessToken(data.accessToken, data.user);
    applyUser(data.user);
    setPasswordChanges((count) => count + 1);
  }
  async function logout() {
    await api.post("/auth/logout");
    setAccessToken(undefined);
    applyUser(null);
    cache.clear();
  }
  const reloadUser = useCallback(async () => {
    const before = currentUser.current?.id;
    const { data } = await api.get("/auth/me");
    if (currentUser.current?.id !== before || data.user.id !== before) return;
    setSessionUser(data.user);
    applyUser(data.user);
    return data.user;
  }, [applyUser]);
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authenticate,
        logout,
        reloadUser,
        changePassword,
        confirmEmail,
        passwordChanges,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
