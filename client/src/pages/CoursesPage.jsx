import { Bell, BookOpen, ChevronRight, Clock3 } from 'lucide-react';
import { Link } from 'react-router-dom';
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

function CourseCard({ course, pending, onToggleWaitlist }) {
  const comingSoon = course.status === 'coming_soon';

  return (
    <article className={`study-card course-card${comingSoon ? ' course-card-coming' : ''}`}>
      <div className="course-card-topline">
        <span className="course-card-icon" aria-hidden="true">
          {comingSoon ? <Clock3 size={19} /> : <BookOpen size={19} />}
        </span>
        <span className={`status-badge${comingSoon ? ' status-badge-muted' : ''}`}>
          {comingSoon ? 'Coming Soon' : 'Active'}
        </span>
      </div>
      {comingSoon ? (
        <h2>{course.code}</h2>
      ) : (
        <Link className="course-card-title" to={`/dashboard/courses/${encodeURIComponent(course.code)}`}>
          <h2>{course.code}</h2>
          <ChevronRight aria-hidden="true" size={18} />
        </Link>
      )}
      <p className="course-card-description">{course.title}</p>
      <div className="course-card-stats">
        <span>{course.resource_count ?? 0} resources</span>
        <span>{course.video_count ?? 0} videos</span>
      </div>
      <div className="course-card-footer">
        {comingSoon ? (
          <button
            aria-pressed={Boolean(course.on_waitlist)}
            className={course.on_waitlist ? 'button button-outline' : 'button button-primary'}
            disabled={pending}
            onClick={() => onToggleWaitlist(course)}
            type="button"
          >
            <Bell aria-hidden="true" size={15} />
            {pending ? 'Updating…' : course.on_waitlist ? 'Leave waitlist' : 'Notify Me'}
          </button>
        ) : (
          <span className={`enrollment-label${course.is_enrolled ? ' enrollment-label-active' : ''}`}>
            {course.is_enrolled ? 'Enrolled' : 'Open to explore'}
          </span>
        )}
      </div>
    </article>
  );
}

export default function CoursesPage() {
  const { data, setData, loading, error, retry } = useApiData('/api/courses');
  const [pendingCourseId, setPendingCourseId] = useState(null);
  const [actionError, setActionError] = useState('');
  const courses = data?.courses || [];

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
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingCourseId(null);
    }
  }

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Browse your curriculum and open the materials for each course."
        eyebrow="Your learning space"
        title="Courses"
      />
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      {loading ? (
        <LoadingState label="Loading courses" />
      ) : error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : courses.length === 0 ? (
        <EmptyState
          description="Courses will appear here when they are available."
          title="No courses yet"
        />
      ) : (
        <div className="study-card-grid course-card-grid">
          {courses.map((course) => (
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
