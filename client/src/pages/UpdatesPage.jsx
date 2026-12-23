import { Bell, Check } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../lib/api';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';

function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(new Date(value));
}

export default function UpdatesPage() {
  const { data, setData, loading, error, retry } = useApiData('/api/announcements');
  const [pendingId, setPendingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const announcements = data?.announcements || [];
  const unreadCount = announcements.filter((announcement) => !announcement.is_read).length;

  async function markAsRead(announcement) {
    setPendingId(announcement.id);
    setActionError('');

    try {
      await apiRequest(`/api/announcements/${announcement.id}/read`, {
        method: 'POST',
      });
      setData((current) => ({
        ...current,
        announcements: current.announcements.map((entry) => (
          entry.id === announcement.id ? { ...entry, is_read: true } : entry
        )),
      }));
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Department announcements and course updates."
        eyebrow="Stay up to date"
        title="Updates"
      >
        <span className="page-count">{unreadCount} unread</span>
      </DashboardPageHeading>
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      {loading ? (
        <LoadingState label="Loading updates" />
      ) : error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : announcements.length === 0 ? (
        <EmptyState
          description="New department and course announcements will appear here."
          title="You’re all caught up"
        />
      ) : (
        <div className="study-card-list announcement-list">
          {announcements.map((announcement) => (
            <article
              className={`study-card announcement-card${announcement.is_read ? '' : ' announcement-card-unread'}`}
              key={announcement.id}
            >
              <span className="announcement-icon" aria-hidden="true"><Bell size={18} /></span>
              <div className="announcement-copy">
                <div className="announcement-title-row">
                  <h2>{announcement.title}</h2>
                  <span className={`status-badge${announcement.is_read ? ' status-badge-muted' : ''}`}>
                    {announcement.is_read ? 'Read' : 'Unread'}
                  </span>
                </div>
                <p>{announcement.body}</p>
                <div className="announcement-meta">
                  {announcement.course_code && <span>{announcement.course_code}</span>}
                  {announcement.published_at && <time dateTime={announcement.published_at}>{formatDate(announcement.published_at)}</time>}
                </div>
              </div>
              {!announcement.is_read ? (
                <button
                  className="button button-outline"
                  disabled={pendingId === announcement.id}
                  onClick={() => markAsRead(announcement)}
                  type="button"
                >
                  {pendingId === announcement.id
                    ? 'Saving…'
                    : `Mark as read: ${announcement.title}`}
                </button>
              ) : (
                <span aria-label="Read" className="announcement-read-mark"><Check size={17} /></span>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
