import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api';

export default function useApiData(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!path) {
      setData(null);
      setError(null);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setData(null);
    setError(null);
    setLoading(true);

    apiRequest(path, { signal: controller.signal })
      .then((response) => {
        if (active) setData(response);
      })
      .catch((requestError) => {
        if (active && requestError.name !== 'AbortError') {
          setError(requestError);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [path, retryCount]);

  const retry = useCallback(() => {
    setRetryCount((current) => current + 1);
  }, []);

  return { data, setData, error, loading, retry };
}
