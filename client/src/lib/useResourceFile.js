import { useState } from 'react';
import { apiRequest } from './api';

export default function useResourceFile() {
  const [openingId, setOpeningId] = useState(null);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(null);

  async function openResource(resource) {
    let popup = null;
    setOpeningId(resource.id);
    setError('');
    setFallback(null);

    try {
      popup = window.open('', '_blank');
      if (popup) popup.opener = null;
      const { url } = await apiRequest(`/api/resources/${resource.id}/file`);
      if (!url) throw new Error('The server did not return a file URL.');
      await apiRequest(`/api/resources/${resource.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ activity_type: 'opened' }),
      });

      if (popup) {
        popup.location.href = url;
      } else {
        setFallback({ title: resource.title, url });
      }
    } catch (requestError) {
      popup?.close();
      setError(requestError.message);
    } finally {
      setOpeningId(null);
    }
  }

  return { openingId, error, fallback, openResource };
}
