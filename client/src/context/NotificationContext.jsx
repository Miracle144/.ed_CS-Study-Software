import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import GlassBanner from '../components/GlassBanner';

const NotificationContext = createContext(null);
const AUTO_DISMISS_MS = 4000;

export function NotificationProvider({ children }) {
  const [notification, setNotification] = useState(null);
  const nextId = useRef(0);
  const timeoutId = useRef(null);

  const dismiss = useCallback(() => {
    if (timeoutId.current !== null) {
      window.clearTimeout(timeoutId.current);
      timeoutId.current = null;
    }
    setNotification(null);
  }, []);

  const notify = useCallback((message) => {
    if (!message || typeof message.title !== 'string' || !message.title.trim()) {
      throw new TypeError('A notification requires a non-empty title.');
    }

    if (timeoutId.current !== null) window.clearTimeout(timeoutId.current);
    setNotification({
      id: ++nextId.current,
      title: message.title.trim(),
      description: typeof message.description === 'string' ? message.description.trim() : '',
      kind: message.kind || 'success',
    });
    timeoutId.current = window.setTimeout(() => {
      timeoutId.current = null;
      setNotification(null);
    }, AUTO_DISMISS_MS);
  }, []);

  useEffect(() => () => {
    if (timeoutId.current !== null) window.clearTimeout(timeoutId.current);
  }, []);

  return (
    <NotificationContext.Provider value={notify}>
      {children}
      <GlassBanner notification={notification} onDismiss={dismiss} />
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotification must be used within a NotificationProvider.');
  return context;
}
