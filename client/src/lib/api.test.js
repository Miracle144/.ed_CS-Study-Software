import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './api';

describe('apiRequest', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the default API URL and attaches the stored bearer token', async () => {
    localStorage.setItem('ed:auth-token:v1', 'test-token');
    fetch.mockResolvedValue(new Response(JSON.stringify({ user: { id: 'user-1' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    await apiRequest('/api/auth/me');

    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('surfaces API errors with the server message and status', async () => {
    fetch.mockResolvedValue(new Response(JSON.stringify({ error: 'Invalid credentials' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(apiRequest('/api/auth/login')).rejects.toMatchObject({
      message: 'Invalid credentials',
      status: 401,
    });
  });
});
