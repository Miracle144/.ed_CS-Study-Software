import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  apiRequest,
  getAccessToken,
  removeAccessToken,
  saveAccessToken,
} from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState({
    user: null,
    status: 'loading',
    error: null,
  });
  const requestId = useRef(0);

  const restoreSession = useCallback(async () => {
    const currentRequestId = ++requestId.current;

    try {
      const token = getAccessToken();
      if (!token) {
        setSession({ user: null, status: 'anonymous', error: null });
        return;
      }

      setSession((current) => ({ ...current, status: 'loading', error: null }));
      const response = await apiRequest('/api/auth/me');

      if (currentRequestId === requestId.current) {
        setSession({ user: response.user, status: 'authenticated', error: null });
      }
    } catch (error) {
      if (currentRequestId !== requestId.current) {
        return;
      }

      if (error.status === 401) {
        try {
          removeAccessToken();
        } catch (storageError) {
          setSession({ user: null, status: 'error', error: storageError });
          return;
        }

        setSession({ user: null, status: 'anonymous', error: null });
        return;
      }

      setSession({ user: null, status: 'error', error });
    }
  }, []);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  const login = useCallback(async ({ identifier, password }) => {
    const currentRequestId = ++requestId.current;
    const response = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });

    saveAccessToken(response.token);
    if (currentRequestId === requestId.current) {
      setSession({ user: response.user, status: 'authenticated', error: null });
    }

    return response.user;
  }, []);

  const register = useCallback(async ({ full_name, email, username, password }) => {
    const currentRequestId = ++requestId.current;
    const response = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ full_name, email, username, password }),
    });

    saveAccessToken(response.token);
    if (currentRequestId === requestId.current) {
      setSession({ user: response.user, status: 'authenticated', error: null });
    }

    return response.user;
  }, []);

  const logout = useCallback(() => {
    requestId.current += 1;
    let storageError = null;

    try {
      removeAccessToken();
    } catch (error) {
      storageError = error;
    }

    setSession({ user: null, status: 'anonymous', error: storageError });

    if (storageError) {
      throw storageError;
    }
  }, []);

  const value = useMemo(() => ({
    user: session.user,
    loading: session.status === 'loading',
    error: session.error,
    isAuthenticated: session.status === 'authenticated',
    login,
    register,
    logout,
    retryRestore: restoreSession,
  }), [session, login, register, logout, restoreSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }

  return context;
}
