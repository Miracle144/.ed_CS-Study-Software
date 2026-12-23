import { useMemo, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';
import useResourceFile from '../lib/useResourceFile';

const emptyFilters = {
  course_id: '',
  resource_type: '',
  semester: '',
  academic_session: '',
  q: '',
};
const emptyCourses = [];

function resourcePath(filters) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return query ? `/api/resources?${query}` : '/api/resources';
}

function ResourceCard({ resource, onOpen, onComplete, opening, completing, completed }) {
  return (
    <article className="study-card library-resource-card">
      <div className="library-resource-heading">
        <span className="resource-card-icon" aria-hidden="true"><FileText size={18} /></span>
        <span className="status-badge">{resource.resource_type}</span>
      </div>
      <div className="resource-card-content">
        <h2>{resource.title}</h2>
        <p>{resource.description || 'Course resource'}</p>
        <div className="resource-badges">
          {[resource.semester, resource.academic_session, resource.course_code]
            .filter(Boolean)
            .map((badge) => <span key={badge}>{badge}</span>)}
        </div>
      </div>
      <div className="library-resource-actions">
        <button
          className="button button-outline"
          disabled={opening}
          onClick={() => onOpen(resource)}
          type="button"
        >
          {opening ? 'Opening…' : `Open ${resource.title}`}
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
  const coursesState = useApiData('/api/courses');
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const queryPath = useMemo(() => resourcePath(appliedFilters), [appliedFilters]);
  const resourcesState = useApiData(queryPath);
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [pendingAction, setPendingAction] = useState('');
  const [actionError, setActionError] = useState('');
  const fileState = useResourceFile();
  const resources = resourcesState.data?.resources || [];
  const courses = coursesState.data?.courses || emptyCourses;
  const courseCodeById = useMemo(
    () => new Map(courses.map((course) => [course.id, course.code])),
    [courses],
  );

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  async function logActivity(resource, activityType) {
    const actionKey = `${resource.id}:${activityType}`;
    setPendingAction(actionKey);
    setActionError('');

    try {
      await apiRequest(`/api/resources/${resource.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ activity_type: activityType }),
      });

      setCompletedIds((current) => new Set(current).add(resource.id));
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingAction('');
    }
  }

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Find verified notes, past questions, and course materials."
        eyebrow="Study materials"
        title="Learning Library"
      />
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      {fileState.error && <InlineMessage variant="error">{fileState.error}</InlineMessage>}
      {fileState.fallback && (
        <InlineMessage>
          <a href={fileState.fallback.url} rel="noreferrer" target="_blank">
            Open {fileState.fallback.title} PDF
          </a>
        </InlineMessage>
      )}
      {coursesState.error && (
        <InlineMessage variant="error">
          Course filters are unavailable. <button className="text-button" onClick={coursesState.retry} type="button">Retry</button>
        </InlineMessage>
      )}
      <form
        className="filter-panel"
        onSubmit={(event) => {
          event.preventDefault();
          setAppliedFilters({ ...filters });
        }}
      >
        <label className="form-field">
          <span>Course</span>
          <select name="course_id" onChange={updateFilter} value={filters.course_id}>
            <option value="">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.code}</option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Resource type</span>
          <input
            name="resource_type"
            onChange={updateFilter}
            placeholder="Any type"
            value={filters.resource_type}
          />
        </label>
        <label className="form-field">
          <span>Semester</span>
          <input
            name="semester"
            onChange={updateFilter}
            placeholder="Any semester"
            value={filters.semester}
          />
        </label>
        <label className="form-field">
          <span>Academic session</span>
          <input
            name="academic_session"
            onChange={updateFilter}
            placeholder="Any session"
            value={filters.academic_session}
          />
        </label>
        <label className="form-field library-search-field">
          <span>Search resources</span>
          <span className="filter-search-input">
            <Search aria-hidden="true" size={16} />
            <input
              name="q"
              onChange={updateFilter}
              placeholder="Search titles and descriptions"
              value={filters.q}
            />
          </span>
        </label>
        <button className="button button-primary filter-submit" type="submit">Apply filters</button>
      </form>

      {resourcesState.loading ? (
        <LoadingState label="Loading resources" />
      ) : resourcesState.error ? (
        <ErrorState error={resourcesState.error} onRetry={resourcesState.retry} />
      ) : resources.length === 0 ? (
        <EmptyState
          description="Try changing your filters or check back when more resources are published."
          title="No resources found"
        />
      ) : (
        <div className="study-card-grid library-card-grid">
          {resources.map((resource) => {
            const completed = completedIds.has(resource.id);
            return (
              <ResourceCard
                completed={completed}
                completing={pendingAction === `${resource.id}:completed`}
                key={resource.id}
                onComplete={(entry) => logActivity(entry, 'completed')}
                onOpen={fileState.openResource}
                opening={fileState.openingId === resource.id}
                resource={{
                  ...resource,
                  course_code: resource.course_code || courseCodeById.get(resource.course_id),
                }}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
