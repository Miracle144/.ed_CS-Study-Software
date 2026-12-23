import { X } from 'lucide-react';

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

export function ResourcePreviewDialog({ resource, onClose }) {
  if (!resource) return null;

  return (
    <div className="resource-preview-backdrop">
      <section
        aria-label="Resource preview"
        aria-modal="true"
        className="resource-preview-dialog"
        role="dialog"
      >
        <button
          aria-label="Close preview"
          className="icon-button resource-preview-close"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={18} />
        </button>
        <p className="section-context">Resource preview</p>
        <h2 id="resource-preview-title">{resource.title}</h2>
        <p className="resource-preview-description">
          {resource.description || 'No description was provided for this resource.'}
        </p>
        <div className="resource-badges">
          {resource.resource_type && <span>{resource.resource_type}</span>}
          {resource.semester && <span>{resource.semester} semester</span>}
          {resource.academic_session && <span>{resource.academic_session}</span>}
        </div>
        <p className="resource-preview-note">
          This preview shows resource details. File access is not available here yet.
        </p>
      </section>
    </div>
  );
}
