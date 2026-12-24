import { ExternalLink, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import useApiData from '../lib/useApiData';
import { apiRequest } from '../lib/api';
import { normalizedResourceType } from '../lib/resourceTypes';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';
import useResourceFile from '../lib/useResourceFile';

const tutorActions = [
  {
    label: 'Explain',
    prompt: "Explain the key idea in this course's PDFs step by step.",
  },
  {
    label: 'Summarize',
    prompt: "Summarize the main ideas in this course's PDFs.",
  },
  {
    label: 'Quiz me',
    prompt: 'Quiz me on this course material one question at a time.',
  },
];

function ResourceCard({ resource, onOpen, opening }) {
  return (
    <article className="study-card resource-card">
      <span className="resource-card-icon" aria-hidden="true"><FileText size={18} /></span>
      <div className="resource-card-content">
        <h3>{resource.title}</h3>
        <p>{resource.description || 'Course resource'}</p>
        <div className="resource-badges">
          {[resource.resource_type, resource.semester, resource.academic_session]
            .filter(Boolean)
            .map((badge) => <span key={badge}>{badge}</span>)}
        </div>
      </div>
      <button
        className="button button-outline"
        disabled={opening}
        onClick={() => onOpen(resource)}
        type="button"
      >
        {opening ? 'Opening…' : `Open ${resource.title}`}
      </button>
    </article>
  );
}

function TutorPanel({ course, resources, initialResourceId }) {
  const [remainingToday, setRemainingToday] = useState(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState('');
  const [selectedResourceId, setSelectedResourceId] = useState(initialResourceId);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [requestError, setRequestError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (resources.some((resource) => resource.id === initialResourceId)) {
      setSelectedResourceId(initialResourceId);
    }
  }, [initialResourceId, resources]);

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
        <div>
          <h2>Study this course with AI</h2>
          <p>Ask for a guided explanation grounded in the uploaded PDFs.</p>
        </div>
        <p aria-live="polite" className="tutor-quota">
          {usageLoading
            ? 'Checking daily limit…'
            : remainingToday === null
              ? 'No daily limit'
              : `Daily messages left: ${remainingToday}`}
        </p>
      </header>

      <label className="tutor-context">
        <span>PDF context</span>
        <select
          aria-label="PDF context"
          onChange={(event) => setSelectedResourceId(event.target.value)}
          value={resources.some((resource) => resource.id === selectedResourceId)
            ? selectedResourceId
            : ''}
        >
          <option value="">All course PDFs</option>
          {resources.map((resource) => (
            <option key={resource.id} value={resource.id}>{resource.title}</option>
          ))}
        </select>
      </label>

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
            Choose a prompt or ask a question. If the PDFs don’t cover it, the tutor will say so.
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
          <span>Your question</span>
          <textarea
            maxLength={2000}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask about a concept, example, or formula"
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
  const requestedTab = searchParams.get('tab');
  const requestedResourceId = searchParams.get('resourceId') || '';
  const { data, loading, error, retry } = useApiData(`/api/courses/${encodeURIComponent(code)}`);
  const [activeTab, setActiveTab] = useState(requestedTab === 'tutor' ? 'tutor' : 'resources');
  const fileState = useResourceFile();
  const resources = data?.resources || [];
  const videos = data?.videos || [];
  const pastQuestions = resources.filter(
    (resource) => normalizedResourceType(resource.resource_type) === 'past_questions',
  );
  const courseResources = resources.filter(
    (resource) => normalizedResourceType(resource.resource_type) !== 'past_questions',
  );

  useEffect(() => {
    if (requestedTab === 'tutor') setActiveTab('tutor');
  }, [requestedTab]);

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
    <section className="study-page">
      <DashboardPageHeading
        description={data.course.title}
        eyebrow="Course materials"
        title={data.course.code}
      />
      {fileState.error && <InlineMessage variant="error">{fileState.error}</InlineMessage>}
      {fileState.fallback && (
        <InlineMessage>
          <a href={fileState.fallback.url} rel="noreferrer" target="_blank">
            Open {fileState.fallback.title} PDF
          </a>
        </InlineMessage>
      )}
      <div aria-label={`${data.course.code} content`} className="content-tabs" role="tablist">
        <button
          aria-label="Resources"
          aria-controls="course-resources-panel"
          aria-selected={activeTab === 'resources'}
          className={activeTab === 'resources' ? 'content-tab content-tab-active' : 'content-tab'}
          id="course-resources-tab"
          onClick={() => setActiveTab('resources')}
          role="tab"
          type="button"
        >
          Resources <span>{resources.length}</span>
        </button>
        <button
          aria-label="Videos"
          aria-controls="course-videos-panel"
          aria-selected={activeTab === 'videos'}
          className={activeTab === 'videos' ? 'content-tab content-tab-active' : 'content-tab'}
          id="course-videos-tab"
          onClick={() => setActiveTab('videos')}
          role="tab"
          type="button"
        >
          Videos <span>{videos.length}</span>
        </button>
        <button
          aria-label="Past Questions"
          aria-controls="course-past-questions-panel"
          aria-selected={activeTab === 'past_questions'}
          className={activeTab === 'past_questions' ? 'content-tab content-tab-active' : 'content-tab'}
          id="course-past-questions-tab"
          onClick={() => setActiveTab('past_questions')}
          role="tab"
          type="button"
        >
          Past Questions <span>{pastQuestions.length}</span>
        </button>
        <button
          aria-label="Tutor"
          aria-controls="course-tutor-panel"
          aria-selected={activeTab === 'tutor'}
          className={activeTab === 'tutor' ? 'content-tab content-tab-active' : 'content-tab'}
          id="course-tutor-tab"
          onClick={() => setActiveTab('tutor')}
          role="tab"
          type="button"
        >
          Tutor
        </button>
      </div>
      {activeTab === 'resources' ? (
        <div aria-labelledby="course-resources-tab" className="tab-panel" id="course-resources-panel" role="tabpanel">
          {courseResources.length === 0 ? (
            <EmptyState
              description="Verified course resources will appear here."
              title="No resources yet"
            />
          ) : (
            <div className="study-card-list">
              {courseResources.map((resource) => (
                <ResourceCard
                  key={resource.id}
                  onOpen={fileState.openResource}
                  opening={fileState.openingId === resource.id}
                  resource={resource}
                />
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'videos' ? (
        <div aria-labelledby="course-videos-tab" className="tab-panel" id="course-videos-panel" role="tabpanel">
          {videos.length === 0 ? (
            <EmptyState
              description="Curated video lessons will appear here."
              title="No videos yet"
            />
          ) : (
            <div className="study-card-list">
              {videos.map((video) => (
                <article className="study-card video-card" key={video.id}>
                  <div>
                    <p className="video-card-position">Lesson {video.position}</p>
                    <h3>{video.title}</h3>
                  </div>
                  <a
                    aria-label={video.title}
                    className="button button-outline"
                    href={video.video_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Watch <ExternalLink aria-hidden="true" size={15} />
                  </a>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'past_questions' ? (
        <div
          aria-labelledby="course-past-questions-tab"
          className="tab-panel"
          id="course-past-questions-panel"
          role="tabpanel"
        >
          {pastQuestions.length === 0 ? (
            <EmptyState
              description="Past-question resources will appear here when they are published."
              title="No past questions are available for this course yet."
            />
          ) : (
            <div className="study-card-list">
              {pastQuestions.map((resource) => (
                <ResourceCard
                  key={resource.id}
                  onOpen={fileState.openResource}
                  opening={fileState.openingId === resource.id}
                  resource={resource}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          aria-labelledby="course-tutor-tab"
          className="tab-panel"
          id="course-tutor-panel"
          role="tabpanel"
        >
          <TutorPanel
            course={data.course}
            initialResourceId={requestedResourceId}
            resources={resources}
          />
        </div>
      )}
    </section>
  );
}
