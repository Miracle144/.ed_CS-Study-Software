import { BookOpen, ChevronRight, Clock3, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { useNotification } from '../context/NotificationContext';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';

const emptyCourses = [];

function CourseCard({ course, pending, onToggleWaitlist }) {
  const comingSoon = course.status === 'coming_soon';

  return (
    <article className={`study-card course-card${comingSoon ? ' course-card-coming' : ''}`}>
      <div className="course-card-topline">
        <span className="course-card-icon" aria-hidden="true">
          {comingSoon ? <Clock3 size={19} /> : <BookOpen size={19} />}
        </span>
        <span className="course-card-code">{course.code}</span>
        <span className={`status-badge${comingSoon ? ' status-badge-muted' : ''}`}>
          {comingSoon ? 'Coming Soon' : 'Active'}
        </span>
      </div>
      <h2>{course.title}</h2>
      <p className="course-card-description">
        {comingSoon
          ? 'Materials being prepared for this semester.'
          : course.is_enrolled
            ? 'Continue with your course materials.'
            : 'Available to explore this semester.'}
      </p>
      <div className="course-card-stats">
        <span>{course.resource_count ?? 0} resources</span>
        <span>{course.video_count ?? 0} videos</span>
      </div>
      <div className="course-card-footer">
        {comingSoon ? (
          <button
            aria-busy={pending}
            aria-checked={Boolean(course.on_waitlist)}
            aria-label={`Waitlist notifications for ${course.code}`}
            className={`course-waitlist-toggle${course.on_waitlist ? ' course-waitlist-toggle-active' : ''}`}
            disabled={pending}
            onClick={() => onToggleWaitlist(course)}
            role="switch"
            type="button"
          >
            <span aria-hidden="true" className="course-waitlist-track">
              <span className="course-waitlist-thumb" />
            </span>
            <span>{pending ? 'Updating…' : course.on_waitlist ? 'On waitlist' : 'Notify me'}</span>
          </button>
        ) : (
          <>
            <span className={`enrollment-label${course.is_enrolled ? ' enrollment-label-active' : ''}`}>
              {course.is_enrolled ? 'Enrolled' : 'Open to explore'}
            </span>
            <Link
              className="course-card-open"
              to={`/dashboard/courses/${encodeURIComponent(course.code)}`}
            >
              Open Course <ChevronRight aria-hidden="true" size={16} />
            </Link>
          </>
        )}
      </div>
    </article>
  );
}

export default function CoursesPage() {
  const { data, setData, loading, error, retry } = useApiData('/api/courses');
  const [pendingCourseId, setPendingCourseId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const notify = useNotification();
  const courses = data?.courses || emptyCourses;
  const visibleCourses = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return courses.filter((course) => {
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'active' ? course.status === 'active' : course.status === 'coming_soon');
      const matchesSearch = !query
        || `${course.code} ${course.title}`.toLocaleLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [courses, search, statusFilter]);

  async function toggleWaitlist(course) {
    setPendingCourseId(course.id);
    setActionError('');

    try {
      const response = await apiRequest(`/api/courses/${course.id}/waitlist`, {
        method: 'POST',
      });
      setData((current) => ({
        ...current,
        courses: current.courses.map((entry) => (
          entry.id === course.id
            ? { ...entry, on_waitlist: response.on_waitlist }
            : entry
        )),
      }));
      notify({
        title: 'Waitlist updated',
        description: response.on_waitlist
          ? `You’ll be notified when ${course.code} is available.`
          : `Waitlist notifications for ${course.code} are off.`,
        kind: 'info',
      });
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingCourseId(null);
    }
  }

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Computer Science Department • First Semester"
        eyebrow="Your learning space"
        title="Courses Overview"
      />
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      <div className="course-catalog-controls">
        <label className="course-search">
          <Search aria-hidden="true" size={17} />
          <span className="sr-only">Search courses</span>
          <input
            aria-label="Search courses"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search courses..."
            type="search"
            value={search}
          />
        </label>
        <div aria-label="Course status filters" className="course-status-filters" role="group">
          {[
            ['all', 'All Courses'],
            ['active', 'Active'],
            ['coming_soon', 'Coming Soon'],
          ].map(([value, label]) => (
            <button
              aria-pressed={statusFilter === value}
              className={`course-filter-pill${statusFilter === value ? ' course-filter-pill-active' : ''}`}
              key={value}
              onClick={() => setStatusFilter(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <LoadingState label="Loading courses" />
      ) : error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : courses.length === 0 ? (
        <EmptyState
          description="Courses will appear here when they are available."
          title="No courses yet"
        />
      ) : visibleCourses.length === 0 ? (
        <EmptyState
          description="Try a different search or course status."
          title="No courses match your filters"
        />
      ) : (
        <div className="study-card-grid course-card-grid">
          {visibleCourses.map((course) => (
            <CourseCard
              course={course}
              key={course.id}
              onToggleWaitlist={toggleWaitlist}
              pending={pendingCourseId === course.id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
