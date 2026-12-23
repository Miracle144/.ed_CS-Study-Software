import { ExternalLink, FileText } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
  ResourcePreviewDialog,
} from '../components/DashboardUi';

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

export default function CourseDetailPage() {
  const { code = '' } = useParams();
  const { data, loading, error, retry } = useApiData(`/api/courses/${encodeURIComponent(code)}`);
  const [activeTab, setActiveTab] = useState('resources');
  const [preview, setPreview] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [actionError, setActionError] = useState('');
  const resources = data?.resources || [];
  const videos = data?.videos || [];

  async function openResource(resource) {
    setOpeningId(resource.id);
    setActionError('');

    try {
      await apiRequest(`/api/resources/${resource.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ activity_type: 'opened' }),
      });
      setPreview(resource);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setOpeningId(null);
    }
  }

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
      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      <div aria-label={`${data.course.code} content`} className="content-tabs" role="tablist">
        <button
          aria-label="Resources"
          aria-controls="course-resources-panel"
          aria-selected={activeTab === 'resources'}
          className={activeTab === 'resources' ? 'content-tab content-tab-active' : 'content-tab'}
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
          onClick={() => setActiveTab('videos')}
          role="tab"
          type="button"
        >
          Videos <span>{videos.length}</span>
        </button>
      </div>
      {activeTab === 'resources' ? (
        <div aria-labelledby="course-resources-tab" className="tab-panel" id="course-resources-panel" role="tabpanel">
          {resources.length === 0 ? (
            <EmptyState
              description="Verified course resources will appear here."
              title="No resources yet"
            />
          ) : (
            <div className="study-card-list">
              {resources.map((resource) => (
                <ResourceCard
                  key={resource.id}
                  onOpen={openResource}
                  opening={openingId === resource.id}
                  resource={resource}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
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
      )}
      <ResourcePreviewDialog onClose={() => setPreview(null)} resource={preview} />
    </section>
  );
}
