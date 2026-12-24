import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { normalizedResourceType } from '../lib/resourceTypes';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';
import useApiData from '../lib/useApiData';
import useResourceFile from '../lib/useResourceFile';

const PAGE_SIZE = 12;
const emptyCourses = [];
const emptyResources = [];

function readableResourceType(value) {
  const normalized = normalizedResourceType(value);
  if (normalized === 'past_questions') return 'Past Questions';
  return normalized
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => `${word[0].toUpperCase()}${word.slice(1)}`)
    .join(' ') || 'PDF';
}

function formatFileSize(value) {
  if (value === null || value === undefined || value === '') return 'Size unavailable';
  const bytes = Number(value);
  if (!Number.isSafeInteger(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ResourceCard({
  resource,
  courseCode,
  onOpen,
  onDownload,
  opening,
  downloading,
  onComplete,
  completing,
  completed,
}) {
  const tutorHref = courseCode
    ? `/dashboard/courses/${encodeURIComponent(courseCode)}?tab=tutor&resourceId=${encodeURIComponent(resource.id)}`
    : null;

  return (
    <article className="study-card library-resource-card">
      <div className="library-resource-icon" aria-hidden="true">
        <FileText size={20} />
      </div>
      <div className="library-resource-main">
        <div className="library-resource-title-row">
          <div>
            <h2>{resource.title}</h2>
            {courseCode && <span className="library-course-badge">{courseCode}</span>}
          </div>
          <span className="library-type-badge">{readableResourceType(resource.resource_type)}</span>
        </div>
        {resource.description && <p className="library-resource-description">{resource.description}</p>}
        <div className="library-resource-metadata">
          {[resource.academic_session, resource.semester, formatFileSize(resource.file_size_bytes)]
            .filter(Boolean)
            .map((value, index) => <span key={`${index}-${value}`}>{value}</span>)}
          <span className={resource.ai_indexed ? 'library-indexed' : 'library-not-indexed'}>
            {resource.ai_indexed ? 'AI Indexed' : 'Not indexed'}
          </span>
        </div>
      </div>
      <div className="library-resource-actions">
        <button
          aria-label={`Open ${resource.title}`}
          className="button button-outline"
          disabled={opening}
          onClick={() => onOpen(resource)}
          type="button"
        >
          {opening ? 'Opening…' : 'Open'}
        </button>
        {tutorHref ? (
          <Link
            aria-label={`Ask AI Tutor: ${resource.title}`}
            className="button button-quiet"
            to={tutorHref}
          >
            Ask AI Tutor
          </Link>
        ) : (
          <button className="button button-quiet" disabled type="button">
            Ask AI Tutor
          </button>
        )}
        <button
          aria-label={`Download ${resource.title}`}
          className="button button-outline library-download"
          disabled={downloading}
          onClick={() => onDownload(resource)}
          type="button"
        >
          <Download aria-hidden="true" size={15} />
          {downloading ? 'Downloading…' : 'Download'}
        </button>
        <button
          aria-pressed={completed}
          className={completed ? 'button button-complete' : 'button button-primary'}
          disabled={completed || completing}
          onClick={() => onComplete(resource)}
          type="button"
        >
          {completed
            ? `Completed: ${resource.title}`
            : completing
              ? 'Saving…'
              : `Mark ${resource.title} completed`}
        </button>
      </div>
    </article>
  );
}

export default function LibraryPage() {
  const { user } = useAuth();
  const coursesState = useApiData('/api/courses');
  const resourcesState = useApiData('/api/resources');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [courseId, setCourseId] = useState('');
  const [session, setSession] = useState('');
  const [semester, setSemester] = useState('');
  const [page, setPage] = useState(1);
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [pendingAction, setPendingAction] = useState('');
  const [actionError, setActionError] = useState('');
  const searchRef = useRef(null);
  const fileState = useResourceFile();
  const resources = resourcesState.data?.resources || emptyResources;
  const courses = coursesState.data?.courses || emptyCourses;
  const courseCodeById = useMemo(
    () => new Map(courses.map((course) => [course.id, course.code])),
    [courses],
  );
  const sessions = useMemo(
    () => [...new Set(resources.map((resource) => resource.academic_session).filter(Boolean))].sort(),
    [resources],
  );
  const semesters = useMemo(
    () => [...new Set(resources.map((resource) => resource.semester).filter(Boolean))].sort(),
    [resources],
  );
  const matchingResources = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();
    return resources.filter((resource) => {
      const resourceCourseCode = resource.course_code || courseCodeById.get(resource.course_id) || '';
      const searchableText = [
        resource.title,
        resource.description,
        resource.resource_type,
        resource.academic_session,
        resource.semester,
        resourceCourseCode,
      ].filter(Boolean).join(' ').toLowerCase();
      const isPastQuestions = normalizedResourceType(resource.resource_type) === 'past_questions';
      return (!searchTerm || searchableText.includes(searchTerm))
        && (!courseId || resource.course_id === courseId)
        && (!session || resource.academic_session === session)
        && (!semester || resource.semester === semester)
        && (typeFilter === 'all'
          || (typeFilter === 'past_questions' ? isPastQuestions : !isPastQuestions));
    });
  }, [courseCodeById, courseId, query, resources, semester, session, typeFilter]);
  const pageCount = Math.max(1, Math.ceil(matchingResources.length / PAGE_SIZE));
  const visibleResources = matchingResources.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageStart = matchingResources.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const pageEnd = Math.min(page * PAGE_SIZE, matchingResources.length);
  const canPublish = user.role === 'admin' || user.role === 'content_manager';

  useEffect(() => {
    function focusSearch(event) {
      const isShortcut = (event.metaKey || event.ctrlKey)
        && event.key.toLowerCase() === 'k'
        && !event.altKey
        && !event.shiftKey;
      if (!isShortcut) return;

      const target = event.target;
      const isEditingText = target instanceof HTMLElement
        && target !== searchRef.current
        && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (isEditingText) return;

      event.preventDefault();
      searchRef.current?.focus();
    }

    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  function updateFilter(update) {
    update();
    setPage(1);
  }

  async function completeResource(resource) {
    setPendingAction(resource.id);
    setActionError('');

    try {
      await apiRequest(`/api/resources/${resource.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ activity_type: 'completed' }),
      });
      setCompletedIds((current) => new Set(current).add(resource.id));
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingAction('');
    }
  }

  return (
    <section className="study-page library-page">
      <DashboardPageHeading
        description="Searchable PDFs, lecture notes, and past questions."
        eyebrow="Study materials"
        title="Library"
      >
        {canPublish && (
          <Link
            aria-label="Upload PDF"
            className="button button-primary library-upload-button"
            to="/dashboard/admin"
          >
            + Upload PDF
          </Link>
        )}
      </DashboardPageHeading>

      {fileState.error && <InlineMessage variant="error">{fileState.error}</InlineMessage>}
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      {fileState.fallback && (
        <InlineMessage>
          <a
            download={fileState.fallback.download ? '' : undefined}
            href={fileState.fallback.url}
            rel="noreferrer"
            target="_blank"
          >
            {fileState.fallback.download ? 'Download' : 'Open'} {fileState.fallback.title} PDF
          </a>
        </InlineMessage>
      )}
      {coursesState.error && (
        <InlineMessage variant="error">
          Course filters are unavailable. <button className="text-button" onClick={coursesState.retry} type="button">Retry</button>
        </InlineMessage>
      )}

      <div className="library-controls">
        <label className="library-search">
          <Search aria-hidden="true" size={19} />
          <input
            aria-label="Search library"
            onChange={(event) => updateFilter(() => setQuery(event.target.value))}
            placeholder="Search resources"
            ref={searchRef}
            type="search"
            value={query}
          />
          <kbd aria-hidden="true">⌘K</kbd>
        </label>

        <div className="library-filter-row">
          <div aria-label="Resource types" className="library-type-filters" role="group">
            {[
              ['all', 'All'],
              ['pdfs', 'PDFs'],
              ['past_questions', 'Past Questions'],
            ].map(([value, label]) => (
              <button
                aria-pressed={typeFilter === value}
                className={typeFilter === value ? 'library-filter-pill library-filter-pill-active' : 'library-filter-pill'}
                key={value}
                onClick={() => updateFilter(() => setTypeFilter(value))}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="library-filter-divider" />
          <label className="library-select-pill">
            <span>Course:</span>
            <select
              aria-label="Course filter"
              onChange={(event) => updateFilter(() => setCourseId(event.target.value))}
              value={courseId}
            >
              <option value="">All</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>{course.code}</option>
              ))}
            </select>
          </label>
          <label className="library-select-pill">
            <span>Session:</span>
            <select
              aria-label="Session filter"
              onChange={(event) => updateFilter(() => setSession(event.target.value))}
              value={session}
            >
              <option value="">All</option>
              {sessions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="library-select-pill">
            <span>Semester:</span>
            <select
              aria-label="Semester filter"
              onChange={(event) => updateFilter(() => setSemester(event.target.value))}
              value={semester}
            >
              <option value="">All</option>
              {semesters.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
      </div>

      {resourcesState.loading ? (
        <LoadingState label="Loading library resources" />
      ) : resourcesState.error ? (
        <ErrorState error={resourcesState.error} onRetry={resourcesState.retry} />
      ) : matchingResources.length === 0 ? (
        <EmptyState
          description="Try changing your search or filters, or check back when more resources are published."
          title={resources.length ? 'No matching resources' : 'No resources yet'}
        />
      ) : (
        <>
          <div aria-live="polite" className="library-resource-list">
            {visibleResources.map((resource) => (
              <ResourceCard
                courseCode={resource.course_code || courseCodeById.get(resource.course_id)}
                downloading={fileState.downloadingId === resource.id}
                key={resource.id}
                onDownload={fileState.downloadResource}
                onOpen={fileState.openResource}
                opening={fileState.openingId === resource.id}
                onComplete={completeResource}
                completing={pendingAction === resource.id}
                completed={completedIds.has(resource.id)}
                resource={resource}
              />
            ))}
          </div>
          <footer className="library-pagination">
            <p>Showing {pageStart}–{pageEnd} of {matchingResources.length} resources</p>
            <div>
              <button
                className="button button-outline"
                disabled={page === 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                type="button"
              >
                Previous page
              </button>
              <button
                className="button button-outline"
                disabled={page >= pageCount}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                type="button"
              >
                Next page
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}
