import { useState } from 'react';
import { apiRequest } from './api';

export default function useResourceFile() {
  const [openingId, setOpeningId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(null);

  async function requestResourceFile(resource, activityType) {
    const downloading = activityType === 'downloaded';
    let popup = null;
    if (downloading) setDownloadingId(resource.id);
    else setOpeningId(resource.id);
    setError('');
    setFallback(null);

    try {
      popup = window.open('', '_blank');
      if (popup) popup.opener = null;
      const downloadQuery = downloading ? '?download=true' : '';
      const { url } = await apiRequest(
        `/api/resources/${resource.id}/file${downloadQuery}`,
      );
      if (!url) throw new Error('The server did not return a file URL.');
      await apiRequest(`/api/resources/${resource.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ activity_type: activityType }),
      });

      if (popup) {
        popup.location.href = url;
      } else {
        setFallback({ title: resource.title, url, download: downloading });
      }
    } catch (requestError) {
      popup?.close();
      setError(requestError.message);
    } finally {
      if (downloading) setDownloadingId(null);
      else setOpeningId(null);
    }
  }

  return {
    openingId,
    downloadingId,
    error,
    fallback,
    openResource: (resource) => requestResourceFile(resource, 'opened'),
    downloadResource: (resource) => requestResourceFile(resource, 'downloaded'),
  };
}
