import { existsSync, readFileSync } from 'node:fs';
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

  it('ships the study wallpaper and resolves a saved theme before styles paint', () => {
    const html = readFileSync('index.html', 'utf8');

    expect(existsSync('public/study-wallpaper.jpg')).toBe(true);
    expect(html).toMatch(/ed:theme:v1/);
    expect(html).toMatch(/prefers-color-scheme:\s*dark/);
    expect(html).toMatch(/dataset\.theme/);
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

  it('lets visitors toggle and persist the theme from the public navbar', async () => {
    const actor = userEvent.setup();

    renderApp('/');

    await actor.click(screen.getByRole('button', { name: 'Switch to light mode' }));

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('ed:theme:v1')).toBe('light');
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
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
    expect(primaryRule?.[1]).toMatch(/background-color:\s*var\(--blue\)/i);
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

  it('lets an authenticated user select a theme and preserves the Updates route', async () => {
    localStorage.setItem('ed:auth-token:v1', 'stored-token');
    fetch.mockImplementation(async (input) => {
      const url = new URL(input);
      if (url.pathname === '/api/auth/me') return jsonResponse({ user });
      if (url.pathname === '/api/announcements') return jsonResponse({ announcements: [] });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });
    const actor = userEvent.setup();

    renderApp('/dashboard/settings');

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    const themeOptions = screen.getByRole('radiogroup', { name: 'Appearance' });
    expect(themeOptions).toBeInTheDocument();
    await actor.click(screen.getByRole('radio', { name: /Light Mode/ }));

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(localStorage.getItem('ed:theme:v1')).toBe('light');
    });

    expect(screen.getByRole('link', { name: 'Platform updates' })).toHaveAttribute(
      'href',
      '/dashboard/updates',
    );
    await actor.click(screen.getByRole('link', { name: 'Platform updates' }));
    expect(await screen.findByRole('heading', { name: 'Updates' })).toBeInTheDocument();
  });

  it('shows Settings in both dashboard navs and toggles the desktop theme', async () => {
    localStorage.setItem('ed:auth-token:v1', 'stored-token');
    fetch.mockResolvedValue(jsonResponse({ user }));
    const actor = userEvent.setup();

    renderApp('/dashboard');

    await screen.findByText('Ada Student');
    const desktopNav = screen.getByLabelText('Dashboard navigation');
    const mobileNav = screen.getByLabelText('Mobile dashboard navigation');
    expect(desktopNav).toHaveTextContent('Settings');
    expect(mobileNav).toHaveTextContent('Settings');
    expect(desktopNav).not.toHaveTextContent('Updates');
    expect(desktopNav).not.toHaveTextContent('Admin Panel');
    expect(mobileNav).not.toHaveTextContent('Admin Panel');

    await actor.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    await actor.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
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
