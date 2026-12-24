import { Bell, BookOpen, ExternalLink, FileText, Search, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import useApiData from '../lib/useApiData';
import { apiRequest } from '../lib/api';
import { normalizedResourceType } from '../lib/resourceTypes';
import {
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';
import useResourceFile from '../lib/useResourceFile';
import { useAuth } from '../context/AuthContext';

const tutorActions = [
  {
    label: 'Explain key concepts',
    prompt: "Explain the key idea in this course's PDFs step by step.",
  },
  {
    label: 'Summarize document',
    prompt: "Summarize the main ideas in this course's PDFs.",
  },
  {
    label: 'Quiz me on this resource',
    prompt: 'Quiz me on this course material one question at a time.',
  },
  {
    label: 'Generate flashcards',
    prompt: 'Create a concise set of question-and-answer flashcards from this course material.',
  },
];

function ResourceRow({ resource, active, onSelect, onOpen, opening }) {
  return (
    <article className={`course-resource-row${active ? ' course-resource-row-active' : ''}`}>
      <button
        aria-pressed={active}
        className="course-resource-select"
        onClick={() => onSelect(resource.id)}
        type="button"
      >
        <span aria-hidden="true" className="course-resource-icon"><FileText size={17} /></span>
        <span className="course-resource-copy">
          <strong>{resource.title}</strong>
          <span>
            {normalizedResourceType(resource.resource_type) === 'past_questions'
              ? 'Past questions'
              : resource.resource_type || 'PDF'}
            {resource.description ? ` · ${resource.description}` : ''}
          </span>
        </span>
      </button>
      <button
        aria-label={`Open ${resource.title}`}
        className="course-resource-open"
        disabled={opening}
        onClick={() => onOpen(resource)}
        type="button"
      >
        <ExternalLink aria-hidden="true" size={15} />
      </button>
    </article>
  );
}

function TutorPanel({ course, selectedResourceId }) {
  const [remainingToday, setRemainingToday] = useState(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState('');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [requestError, setRequestError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/api/tutor/usage')
      .then(({ remainingToday: remaining }) => {
        if (active) setRemainingToday(remaining);
      })
      .catch((error) => {
        if (active) setUsageError(error.message);
      })
      .finally(() => {
        if (active) setUsageLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function sendMessage(message) {
    const trimmedMessage = message.trim();
    if (!trimmedMessage || sending) return;

    const history = messages.slice(-6).map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: 'user', content: trimmedMessage }]);
    setDraft('');
    setRequestError('');
    setSending(true);

    try {
      const response = await apiRequest('/api/tutor/chat', {
        method: 'POST',
        body: JSON.stringify({
          courseId: course.id,
          ...(selectedResourceId ? { resourceId: selectedResourceId } : {}),
          message: trimmedMessage,
          history,
        }),
      });
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: response.reply,
          sources: response.sources,
        },
      ]);
      setRemainingToday(response.remainingToday);
    } catch (error) {
      setRequestError(error.message);
      if (error.status === 429) setRemainingToday(0);
    } finally {
      setSending(false);
    }
  }

  function submitMessage(event) {
    event.preventDefault();
    void sendMessage(draft);
  }

  return (
    <section aria-label={`${course.code} AI Tutor`} className="tutor-panel">
      <header className="tutor-panel-heading">
        <div className="tutor-title-block">
          <span aria-hidden="true" className="tutor-status-dot" />
          <div>
            <h2>.ed Tutor — AI Assistant</h2>
            <p>Course-grounded help from your uploaded materials</p>
          </div>
        </div>
        <p aria-live="polite" className="tutor-quota">
          {usageLoading
            ? 'Checking daily limit…'
            : remainingToday === null
              ? 'No daily limit'
              : `Daily messages left: ${remainingToday}`}
        </p>
      </header>

      <div aria-label="Tutor quick actions" className="tutor-quick-actions">
        {tutorActions.map(({ label, prompt }) => (
          <button
            className="button button-outline tutor-action"
            disabled={sending}
            key={label}
            onClick={() => void sendMessage(prompt)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {usageError && <InlineMessage variant="error">{usageError}</InlineMessage>}
      {requestError && <InlineMessage variant="error">{requestError}</InlineMessage>}

      <div aria-live="polite" className="tutor-transcript" role="log">
        {messages.length === 0 ? (
          <p className="tutor-empty">
            Select a document or choose a prompt to get a guided explanation grounded in your course PDFs.
          </p>
        ) : messages.map((message, index) => (
          <article
            className={`tutor-message tutor-message-${message.role}`}
            key={`${message.role}-${index}`}
          >
            <h3>{message.role === 'assistant' ? '.ed Tutor' : 'You'}</h3>
            <p>{message.content}</p>
            {message.sources?.length > 0 && (
              <ul className="tutor-sources">
                {message.sources.map((source) => (
                  <li key={source.resourceId}>Source: {source.title}</li>
                ))}
              </ul>
            )}
          </article>
        ))}
        {sending && <p className="tutor-thinking" role="status">Thinking through this…</p>}
      </div>

      <form className="tutor-compose" onSubmit={submitMessage}>
        <label className="tutor-question">
          <span className="visually-hidden">Your question</span>
          <textarea
            maxLength={2000}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={selectedResourceId
              ? 'Ask about any concept, example, or formula from this PDF...'
              : 'Ask about any concept, example, or formula from these course materials...'}
            value={draft}
          />
        </label>
        <button
          className="button button-primary tutor-send"
          disabled={sending || !draft.trim()}
          type="submit"
        >
          {sending ? 'Sending…' : 'Send question'}
        </button>
      </form>
    </section>
  );
}

export default function CourseDetailPage() {
  const { code = '' } = useParams();
  const [searchParams] = useSearchParams();
  const requestedResourceId = searchParams.get('resourceId') || '';
  const { data, loading, error, retry } = useApiData(`/api/courses/${encodeURIComponent(code)}`);
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [selectedResourceId, setSelectedResourceId] = useState(requestedResourceId);
  const fileState = useResourceFile();
  const resources = data?.resources || [];
  const videos = data?.videos || [];
  const selectedResource = resources.find((resource) => resource.id === selectedResourceId)
    || resources[0]
    || null;
  const displayedResources = resources.filter((resource) => {
    const type = normalizedResourceType(resource.resource_type);
    const matchesType = resourceFilter === 'all'
      || (resourceFilter === 'past_questions'
        ? type === 'past_questions'
        : type !== 'past_questions');
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query
      || `${resource.title} ${resource.description || ''}`.toLocaleLowerCase().includes(query);
    return matchesType && matchesSearch;
  });

  useEffect(() => {
    setSelectedResourceId(requestedResourceId);
  }, [code, requestedResourceId]);

  if (loading) {
    return <LoadingState label="Loading course" />;
  }
  if (error) {
    return <ErrorState error={error} onRetry={retry} />;
  }
  if (!data?.course) {
    return (
      <EmptyState description="This course may have been removed." title="Course not found" />
    );
  }

  return (
    <section className="course-workspace">
      <header className="course-workspace-topbar">
        <nav aria-label="Breadcrumb" className="course-breadcrumb">
          <Link to="/dashboard/courses">Courses</Link>
          <span aria-hidden="true">/</span>
          <h1>{data.course.code} — {data.course.title}</h1>
        </nav>
        <div className="course-workspace-actions">
          <label className="course-material-search">
            <Search aria-hidden="true" size={15} />
            <input
              aria-label="Search course materials"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search notes, transcripts, or answers..."
              type="search"
              value={search}
            />
          </label>
          <Link aria-label="Announcements" className="course-icon-link" to="/dashboard/updates">
            <Bell aria-hidden="true" size={17} />
          </Link>
          <span aria-label={user?.full_name || user?.username || 'Student'} className="course-avatar">
            {(user?.full_name || user?.username || 'S').slice(0, 1).toUpperCase()}
          </span>
          <a className="course-syllabus-link" href="#course-resource-list">
            View Syllabus
          </a>
        </div>
      </header>

      <div className="course-workspace-grid">
        <section aria-label="Resources & Documents" className="course-documents-pane">
          <div className="course-documents-heading">
            <h2>Resources &amp; Documents</h2>
            {selectedResource && (
              <div className="course-active-document">
                <span aria-hidden="true" className="course-resource-icon"><FileText size={18} /></span>
                <span>
                  <strong>{selectedResource.title}</strong>
                  <small>{selectedResource.resource_type || 'PDF'} <i>• Active</i></small>
                </span>
                <BookOpen aria-hidden="true" className="course-active-document-mark" size={16} />
              </div>
            )}
          </div>

          <div className="course-quick-tabs">
            <span>Resource Lists / Quick Tabs</span>
            <div aria-label="Filter course resources" className="course-resource-filters">
              <button
                aria-pressed={resourceFilter === 'all'}
                className={resourceFilter === 'all' ? 'course-resource-filter active' : 'course-resource-filter'}
                onClick={() => setResourceFilter('all')}
                type="button"
              >
                All
              </button>
              <button
                aria-pressed={resourceFilter === 'pdfs'}
                className={resourceFilter === 'pdfs' ? 'course-resource-filter active' : 'course-resource-filter'}
                onClick={() => setResourceFilter('pdfs')}
                type="button"
              >
                PDFs
              </button>
              <button
                aria-pressed={resourceFilter === 'past_questions'}
                className={resourceFilter === 'past_questions' ? 'course-resource-filter active' : 'course-resource-filter'}
                onClick={() => setResourceFilter('past_questions')}
                type="button"
              >
                Past Questions
              </button>
            </div>
          </div>

          <div className="course-resource-list" id="course-resource-list">
            {displayedResources.map((resource) => (
              <ResourceRow
                active={selectedResource?.id === resource.id}
                key={resource.id}
                onOpen={fileState.openResource}
                onSelect={setSelectedResourceId}
                opening={fileState.openingId === resource.id}
                resource={resource}
              />
            ))}
            {displayedResources.length === 0 && resourceFilter === 'past_questions' ? (
              <p className="course-resource-empty">No past questions are available for this course yet.</p>
            ) : displayedResources.length === 0 ? (
              <p className="course-resource-empty">
                {search ? 'No course documents match your search.' : 'Verified course resources will appear here.'}
              </p>
            ) : null}
          </div>

          <Link className="course-upload-link" to="/dashboard/library">
            <Upload aria-hidden="true" size={15} />
            Upload new document
          </Link>

          {videos.length > 0 && (
            <section aria-label="Course videos" className="course-video-list">
              <h3>Video lessons</h3>
              {videos.map((video) => (
                <a
                  href={video.video_url}
                  key={video.id}
                  rel="noreferrer"
                  target="_blank"
                >
                  <span>{video.title}</span>
                  <ExternalLink aria-hidden="true" size={13} />
                </a>
              ))}
            </section>
          )}

          <div className="course-index-status">
            <strong>Index Status:</strong>
            <span>Course materials are ready for AI Tutor</span>
          </div>
        </section>

        <div className="course-tutor-column">
          {fileState.error && <InlineMessage variant="error">{fileState.error}</InlineMessage>}
          {fileState.fallback && (
            <InlineMessage>
              <a href={fileState.fallback.url} rel="noreferrer" target="_blank">
                Open {fileState.fallback.title} PDF
              </a>
            </InlineMessage>
          )}
          <TutorPanel course={data.course} selectedResourceId={selectedResource?.id || ''} />
        </div>
      </div>
    </section>
  );
}
