import { readFileSync } from 'node:fs';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AuthProvider } from './context/AuthContext';

const user = {
  id: 'user-1',
  full_name: 'Ada Student',
  email: 'ada@example.com',
  username: 'ada',
  role: 'student',
  tier: 'standard',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('public and protected routes', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the standalone landing page and requested course/pricing content', () => {
    renderApp('/');

    expect(screen.getByRole('heading', {
      name: 'The Academic Companion for Computer Science Students',
    })).toBeInTheDocument();
    for (const course of ['COS 101', 'COS 103', 'STA 111', 'MTH 101', 'PHY 101', 'PHY 107']) {
      expect(screen.getAllByText(course).length).toBeGreaterThan(0);
    }
    expect(screen.getByText('Learning Library')).toBeInTheDocument();
    expect(screen.getByText('Announcements & Progress')).toBeInTheDocument();
    expect(screen.getByText('Standard Pass')).toBeInTheDocument();
    expect(screen.getByText('Founder Pass')).toBeInTheDocument();
    expect(screen.queryByLabelText('Dashboard navigation')).not.toBeInTheDocument();
  });

  it('keeps login and registration pages separate from dashboard navigation', () => {
    const { unmount } = renderApp('/login');
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email or Username')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByLabelText('Dashboard navigation')).not.toBeInTheDocument();

    unmount();
    renderApp('/register');
    for (const label of ['Full Name', 'Email Address', 'Username', 'Password', 'Confirm Password']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText('Dashboard navigation')).not.toBeInTheDocument();
  });

  it('uses a solid, unglowed primary button color', () => {
    const styles = readFileSync('src/styles.css', 'utf8');
    const primaryRule = styles.match(/\.button-primary\s*\{([^}]*)\}/);

    expect(primaryRule).not.toBeNull();
    expect(primaryRule?.[1]).toMatch(/background-color:\s*#312be8/i);
    expect(primaryRule?.[1]).toMatch(/box-shadow:\s*none/i);
    expect(primaryRule?.[1]).not.toMatch(/linear-gradient/);
  });

  it('redirects unauthenticated dashboard visitors to login', async () => {
    renderApp('/dashboard');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    });
  });

  it('restores a stored session with /me before showing the dashboard', async () => {
    localStorage.setItem('ed:auth-token:v1', 'stored-token');
    fetch.mockResolvedValue(jsonResponse({ user }));

    renderApp('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Ada Student')).toBeInTheDocument();
      expect(screen.getByText('Standard')).toBeInTheDocument();
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer stored-token' }),
      }),
    );
  });

  it('shows the branded splash while restoring a stored session', async () => {
    localStorage.setItem('ed:auth-token:v1', 'stored-token');
    let resolveSession;
    fetch.mockReturnValue(new Promise((resolve) => {
      resolveSession = resolve;
    }));

    renderApp('/dashboard');

    const splash = screen.getByRole('status', { name: 'Loading .ed' });
    expect(splash.querySelector('img')).toHaveAttribute('src', '/splash.png');
    resolveSession(jsonResponse({ user }));

    await waitFor(() => {
      expect(screen.getByText('Ada Student')).toBeInTheDocument();
    });
  });

  it('registers, stores the returned session, and navigates to dashboard', async () => {
    const registeredUser = { ...user, full_name: 'New Student', username: 'newstudent' };
    fetch.mockResolvedValue(jsonResponse({ token: 'new-token', user: registeredUser }, 201));
    const actor = userEvent.setup();

    renderApp('/register');

    await actor.type(screen.getByLabelText('Full Name'), 'New Student');
    await actor.type(screen.getByLabelText('Email Address'), 'new@example.com');
    await actor.type(screen.getByLabelText('Username'), 'newstudent');
    await actor.type(screen.getByLabelText('Password'), 'secure-pass-1');
    await actor.type(screen.getByLabelText('Confirm Password'), 'secure-pass-1');
    await actor.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByText('New Student')).toBeInTheDocument();
      expect(screen.getByLabelText('Dashboard navigation')).toBeInTheDocument();
    });
    expect(localStorage.getItem('ed:auth-token:v1')).toBe('new-token');
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          full_name: 'New Student',
          email: 'new@example.com',
          username: 'newstudent',
          password: 'secure-pass-1',
        }),
      }),
    );
  });

  it('logs in and navigates to dashboard', async () => {
    fetch.mockResolvedValue(jsonResponse({ token: 'login-token', user }));
    const actor = userEvent.setup();

    renderApp('/login');

    await actor.type(screen.getByLabelText('Email or Username'), 'ada');
    await actor.type(screen.getByLabelText('Password'), 'secure-pass-1');
    await actor.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => {
      expect(screen.getByText('Ada Student')).toBeInTheDocument();
      expect(screen.getByLabelText('Dashboard navigation')).toBeInTheDocument();
    });
    expect(localStorage.getItem('ed:auth-token:v1')).toBe('login-token');
  });
});
