const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000')
  .replace(/\/+$/, '');
export const AUTH_TOKEN_KEY = 'ed:auth-token:v1';

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function localStorageError(action, cause) {
  const error = new Error(`Unable to ${action} the saved session token.`);
  error.cause = cause;
  return error;
}

export function getAccessToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch (error) {
    throw localStorageError('read', error);
  }
}

export function saveAccessToken(token) {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch (error) {
    throw localStorageError('save', error);
  }
}

export function removeAccessToken() {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch (error) {
    throw localStorageError('remove', error);
  }
}

export async function apiRequest(path, options = {}) {
  const token = getAccessToken();
  const headers = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    if (!response.ok) {
      throw new ApiError('The request failed.', response.status);
    }

    return null;
  }

  const responseText = await response.text();
  let payload = null;

  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch (error) {
      if (response.headers.get('content-type')?.includes('application/json')) {
        throw new ApiError('The server returned an invalid response.', response.status, error);
      }

      payload = { message: responseText };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error || payload?.message || 'The request failed.',
      response.status,
      payload?.details,
    );
  }

  return payload;
}
