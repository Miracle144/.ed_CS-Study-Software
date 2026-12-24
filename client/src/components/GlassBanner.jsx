import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useRef } from 'react';

const icons = {
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
};

export default function GlassBanner({ notification, onDismiss }) {
  const touchStartY = useRef(null);
  if (!notification) return null;

  const Icon = icons[notification.kind] || Info;

  function rememberTouch(event) {
    touchStartY.current = event.changedTouches[0]?.clientY ?? null;
  }

  function dismissOnSwipe(event) {
    const endY = event.changedTouches[0]?.clientY;
    if (touchStartY.current !== null && endY !== undefined
        && touchStartY.current - endY > 36) {
      onDismiss();
    }
    touchStartY.current = null;
  }

  return (
    <aside
      aria-atomic="true"
      aria-live="polite"
      className={`glass-banner glass-banner-${notification.kind}`}
      onTouchEnd={dismissOnSwipe}
      onTouchStart={rememberTouch}
      role="status"
    >
      <span aria-hidden="true" className="glass-banner-icon">
        {notification.kind === 'update' ? (
          <span className="glass-banner-wordmark">.ed</span>
        ) : (
          <Icon size={18} />
        )}
      </span>
      <span className="glass-banner-copy">
        <strong>{notification.title}</strong>
        {notification.description && <span>{notification.description}</span>}
      </span>
      <button
        aria-label="Dismiss notification"
        className="glass-banner-dismiss"
        onClick={onDismiss}
        type="button"
      >
        <X aria-hidden="true" size={16} />
      </button>
      <span aria-hidden="true" className="glass-banner-time">now</span>
    </aside>
  );
}
