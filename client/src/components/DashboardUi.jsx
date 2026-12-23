export function DashboardPageHeading({ eyebrow, title, description, children }) {
  return (
    <header className="study-page-heading">
      <div>
        <p className="section-context">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="study-page-description">{description}</p>}
      </div>
      {children && <div className="study-page-heading-action">{children}</div>}
    </header>
  );
}

export function LoadingState({ label = 'Loading' }) {
  return (
    <div className="content-state" role="status">
      <span className="content-state-mark" aria-hidden="true" />
      <p>{label}…</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="content-state content-state-error" role="alert">
      <h2>We couldn’t load this section</h2>
      <p>{error?.message || 'Try again in a moment.'}</p>
      {onRetry && (
        <button className="button button-outline" onClick={onRetry} type="button">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, children }) {
  return (
    <div className="content-state content-state-empty">
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function InlineMessage({ children, variant = 'success' }) {
  if (!children) return null;

  return (
    <p className={`inline-message inline-message-${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
