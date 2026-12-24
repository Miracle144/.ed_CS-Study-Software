import { useContext } from 'react';
import { NotificationContext } from './notification-context-value';

export default function useNotification() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotification must be used within a NotificationProvider.');
  return context;
}
