import { useState } from 'react';
import { apiRequest } from '../lib/api';
import useNotification from '../context/useNotification';
import useApiData from '../lib/useApiData';
import { useAuth } from '../context/AuthContext';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';

const adminTabs = [
  { id: 'founders', label: 'Founder Verification' },
  { id: 'resources', label: 'Publish Resource' },
  { id: 'announcements', label: 'Post Announcement' },
];

const contentManagerTabs = adminTabs.filter((tab) => tab.id !== 'founders');

function CourseSelect({ courses, name = 'course_id', label = 'Course', required = false, includeGlobal = false }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select defaultValue="" name={name} required={required}>
        <option value="">
          {includeGlobal ? 'All courses (global)' : required ? 'Choose a course' : 'No course linked'}
        </option>
        {courses.map((course) => (
          <option key={course.id} value={course.id}>{course.code}</option>
        ))}
      </select>
    </label>
  );
}

function FounderVerification({ auditState }) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [notes, setNotes] = useState('');
  const [searching, setSearching] = useState(false);
  const [granting, setGranting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function searchUsers(event) {
    event.preventDefault();
    setSearching(true);
    setError('');
    setNotice('');
    setSelectedUser(null);

    try {
      const response = await apiRequest(`/api/admin/users?q=${encodeURIComponent(query.trim())}`);
      setUsers(response.users);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSearching(false);
    }
  }

  async function confirmFounder(event) {
    event.preventDefault();
    if (!selectedUser) return;

    setGranting(true);
    setError('');
    setNotice('');
    const body = { user_id: selectedUser.id };
    if (paymentRef.trim()) body.payment_ref = paymentRef.trim();
    if (notes.trim()) body.notes = notes.trim();

    try {
      const response = await apiRequest('/api/admin/founders/confirm', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSelectedUser(response.user);
      setUsers((current) => current.map((user) => (
        user.id === response.user.id ? response.user : user
      )));
      setNotice('Founder access granted.');
      setPaymentRef('');
      setNotes('');
      auditState.retry();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setGranting(false);
    }
  }

  return (
    <div className="admin-section-grid">
      <section className="study-card admin-form-card">
        <div className="admin-card-heading">
          <div>
            <p className="section-context">Payment confirmation</p>
            <h2>Find a student</h2>
          </div>
        </div>
        {error && <InlineMessage variant="error">{error}</InlineMessage>}
        {notice && <InlineMessage>{notice}</InlineMessage>}
        <form className="admin-search-form" onSubmit={searchUsers}>
          <label className="form-field">
            <span>Search users</span>
            <input
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Username or email"
              value={query}
            />
          </label>
          <button className="button button-outline" disabled={searching} type="submit">
            {searching ? 'Searching…' : 'Search users'}
          </button>
        </form>

        {users.length > 0 && (
          <div className="admin-user-results" aria-label="User search results">
            {users.map((user) => (
              <article className="admin-user-result" key={user.id}>
                <div>
                  <strong>{user.full_name}</strong>
                  <span>{user.username} · {user.email}</span>
                  <small>{user.tier}</small>
                </div>
                <button
                  className="button button-quiet"
                  onClick={() => setSelectedUser(user)}
                  type="button"
                >
                  Select {user.full_name}
                </button>
              </article>
            ))}
          </div>
        )}
        {users.length === 0 && query.trim() && !searching && !error && (
          <p className="admin-hint">Search results will appear here.</p>
        )}

        {selectedUser && (
          <form className="founder-confirm-form" onSubmit={confirmFounder}>
            <div className="selected-user">
              <span className="profile-monogram" aria-hidden="true">
                {(selectedUser.full_name || selectedUser.username).slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>{selectedUser.full_name}</strong>
                <span>{selectedUser.email}</span>
              </div>
            </div>
            <label className="form-field">
              <span>Payment reference</span>
              <input onChange={(event) => setPaymentRef(event.target.value)} value={paymentRef} />
            </label>
            <label className="form-field">
              <span>Notes (optional)</span>
              <textarea onChange={(event) => setNotes(event.target.value)} rows={3} value={notes} />
            </label>
            <button
              className="button button-primary"
              disabled={granting || selectedUser.tier === 'founder'}
              type="submit"
            >
              {granting ? 'Confirming…' : selectedUser.tier === 'founder' ? 'Already a Founder' : 'Confirm founder'}
            </button>
          </form>
        )}
      </section>

      <section className="study-card audit-card">
        <div className="admin-card-heading">
          <div>
            <p className="section-context">Recent activity</p>
            <h2>Founder audit log</h2>
          </div>
          <button
            aria-label="Refresh founder audit log"
            className="icon-button"
            disabled={auditState.loading}
            onClick={auditState.retry}
            type="button"
          >
            Refresh
          </button>
        </div>
        {auditState.loading ? (
          <LoadingState label="Loading audit history" />
        ) : auditState.error ? (
          <ErrorState error={auditState.error} onRetry={auditState.retry} />
        ) : auditState.data?.audit_log?.length ? (
          <div className="audit-list">
            {auditState.data.audit_log.map((entry) => (
              <article className="audit-entry" key={entry.id}>
                <div>
                  <strong>{entry.user_full_name}</strong>
                  <span>{entry.user_username} · {entry.admin_username}</span>
                </div>
                <time dateTime={entry.created_at}>
                  {entry.created_at ? new Date(entry.created_at).toLocaleDateString() : ''}
                </time>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            description="Confirmed Founder passes will appear here."
            title="No audit entries yet"
          />
        )}
      </section>
    </div>
  );
}

function PublishResource({ courses, coursesLoading }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const notify = useNotification();

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!selectedFile) {
      setError('Choose a PDF file before publishing.');
      return;
    }
    const body = new FormData(form);
    body.set('file', selectedFile, selectedFile.name);
    if (!body.get('description')) body.delete('description');

    setSubmitting(true);
    setError('');
    try {
      const { resource } = await apiRequest('/api/resources', {
        method: 'POST',
        body,
      });
      notify({
        title: 'Resource uploaded',
        description: resource?.title || selectedFile.name,
        kind: 'update',
      });
      form.reset();
      setSelectedFile(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="study-card admin-form-card">
      <div className="admin-card-heading">
        <div>
          <p className="section-context">Learning library</p>
          <h2>Publish a resource</h2>
        </div>
      </div>
      {error && <InlineMessage variant="error">{error}</InlineMessage>}
      {coursesLoading ? (
        <LoadingState label="Loading courses" />
      ) : courses.length === 0 ? (
        <EmptyState description="Add a course before publishing resources." title="No courses available" />
      ) : (
        <form className="admin-publish-form" onSubmit={submit}>
          <CourseSelect courses={courses} required />
          <label className="form-field">
            <span>Resource title</span>
            <input maxLength={200} name="title" required />
          </label>
          <label className="form-field">
            <span>Resource type</span>
            <input maxLength={50} name="resource_type" required />
          </label>
          <label className="form-field">
            <span>Academic session</span>
            <input maxLength={50} name="academic_session" placeholder="2026/2027" required />
          </label>
          <label className="form-field">
            <span>Semester</span>
            <input maxLength={50} name="semester" placeholder="First" required />
          </label>
          <label className="form-field admin-form-wide">
            <span>PDF file</span>
            <input
              accept="application/pdf,.pdf"
              name="file"
              onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
              required
              type="file"
            />
            {selectedFile && (
              <small>{selectedFile.name} · {selectedFile.size} bytes</small>
            )}
          </label>
          <label className="form-field admin-form-wide">
            <span>Description (optional)</span>
            <textarea maxLength={2000} name="description" rows={3} />
          </label>
          <button className="button button-primary admin-form-submit" disabled={submitting} type="submit">
            {submitting ? 'Uploading…' : 'Publish resource'}
          </button>
        </form>
      )}
    </section>
  );
}

function PostAnnouncement({ courses, coursesLoading }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const notify = useNotification();

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const body = Object.fromEntries(formData.entries());
    if (!body.course_id) delete body.course_id;

    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      notify({
        title: 'Announcement posted',
        description: typeof body.title === 'string' ? body.title : '',
        kind: 'update',
      });
      form.reset();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="study-card admin-form-card">
      <div className="admin-card-heading">
        <div>
          <p className="section-context">Department updates</p>
          <h2>Post an announcement</h2>
        </div>
      </div>
      {error && <InlineMessage variant="error">{error}</InlineMessage>}
      <form className="admin-announcement-form" onSubmit={submit}>
        <label className="form-field">
          <span>Announcement title</span>
          <input maxLength={200} name="title" required />
        </label>
        <CourseSelect courses={courses} includeGlobal label="Course (optional)" />
        {coursesLoading && <LoadingState label="Loading courses" />}
        <label className="form-field admin-form-wide">
          <span>Announcement body</span>
          <textarea maxLength={10000} name="body" required rows={6} />
        </label>
        <button className="button button-primary admin-form-submit" disabled={submitting} type="submit">
          {submitting ? 'Posting…' : 'Post announcement'}
        </button>
      </form>
    </section>
  );
}

export default function AdminPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const tabs = isAdmin ? adminTabs : contentManagerTabs;
  const [activeTab, setActiveTab] = useState(isAdmin ? 'founders' : 'resources');
  const coursesState = useApiData('/api/courses');
  const auditState = useApiData(isAdmin ? '/api/admin/founders/audit' : null);
  const courses = coursesState.data?.courses || [];

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Manage access, learning resources, and department updates."
        eyebrow="Administration"
        title="Admin Panel"
      />
      <div aria-label="Admin sections" className="content-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            aria-controls={`admin-${tab.id}-panel`}
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? 'content-tab content-tab-active' : 'content-tab'}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {coursesState.error && (
        <InlineMessage variant="error">
          Course options could not be loaded. <button className="text-button" onClick={coursesState.retry} type="button">Retry</button>
        </InlineMessage>
      )}
      <div className="admin-tab-panel" id={`admin-${activeTab}-panel`} role="tabpanel">
        {activeTab === 'founders' && isAdmin ? (
          <FounderVerification auditState={auditState} />
        ) : activeTab === 'resources' ? (
          <PublishResource courses={courses} coursesLoading={coursesState.loading} />
        ) : (
          <PostAnnouncement courses={courses} coursesLoading={coursesState.loading} />
        )}
      </div>
    </section>
  );
}
