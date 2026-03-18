import { useState, useCallback, useEffect } from "react";

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  authenticated: boolean;
}

export function useAuth() {
  const [state, setState] = useState<AuthState>(() => ({
    accessToken: localStorage.getItem("couch_access_token"),
    refreshToken: localStorage.getItem("couch_refresh_token"),
    authenticated:
      !!localStorage.getItem("couch_access_token") ||
      !!localStorage.getItem("couch_token"), // legacy compat
  }));

  const saveTokens = useCallback((tokens: { accessToken: string; refreshToken: string }) => {
    localStorage.setItem("couch_access_token", tokens.accessToken);
    localStorage.setItem("couch_refresh_token", tokens.refreshToken);
    setState({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      authenticated: true,
    });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("couch_access_token");
    localStorage.removeItem("couch_refresh_token");
    localStorage.removeItem("couch_token");
    setState({ accessToken: null, refreshToken: null, authenticated: false });
  }, []);

  const login = useCallback(
    async (token: string) => {
      const res = await fetch("/api/v1/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) throw new Error("Invalid token");
      const data = await res.json();
      saveTokens(data);
    },
    [saveTokens],
  );

  const redeemSetupCode = useCallback(
    async (code: string) => {
      const res = await fetch("/api/v1/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      saveTokens(data);
      return true;
    },
    [saveTokens],
  );

  // Auto-redeem setup code from URL fragment
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#code=")) {
      const code = hash.slice(6);
      // Clear fragment from URL
      history.replaceState(null, "", window.location.pathname + window.location.search);
      redeemSetupCode(code);
    }
  }, [redeemSetupCode]);

  const fetchWithAuth = useCallback(
    async (url: string, options: RequestInit = {}): Promise<Response> => {
      // Try legacy token first
      const legacyToken = localStorage.getItem("couch_token");
      const token = state.accessToken ?? legacyToken;

      let res = await fetch(url, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...options.headers,
        },
      });

      if (res.status === 401 && state.refreshToken) {
        const refreshRes = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: state.refreshToken }),
        });

        if (refreshRes.ok) {
          const { accessToken: newToken } = await refreshRes.json();
          localStorage.setItem("couch_access_token", newToken);
          setState((prev) => ({ ...prev, accessToken: newToken }));

          res = await fetch(url, {
            ...options,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${newToken}`,
              ...options.headers,
            },
          });
        }
      }

      return res;
    },
    [state.accessToken, state.refreshToken],
  );

  /** Get the best available token for WebSocket auth */
  const getWsToken = useCallback((): string => {
    return (
      state.accessToken ??
      localStorage.getItem("couch_token") ??
      ""
    );
  }, [state.accessToken]);

  return {
    ...state,
    login,
    logout,
    redeemSetupCode,
    fetchWithAuth,
    getWsToken,
  };
}
