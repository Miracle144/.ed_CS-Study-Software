import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from './ThemeContext';
import { useTheme } from './useTheme';

function ThemeDetails() {
  const { theme, effectiveTheme, setTheme, toggleTheme } = useTheme();
  return (
    <div>
      <p>Preference: {theme}</p>
      <p>Effective: {effectiveTheme}</p>
      <button onClick={() => setTheme('system')} type="button">Use system</button>
      <button onClick={toggleTheme} type="button">Toggle theme</button>
    </div>
  );
}

function renderTheme() {
  return render(
    <ThemeProvider>
      <ThemeDetails />
    </ThemeProvider>,
  );
}

function mockMediaQuery(initialMatches = false) {
  let matches = initialMatches;
  const listeners = new Set();
  const mediaQuery = {
    get matches() { return matches; },
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((event, listener) => {
      if (event === 'change') listeners.add(listener);
    }),
    removeEventListener: vi.fn((event, listener) => {
      if (event === 'change') listeners.delete(listener);
    }),
    addListener: vi.fn((listener) => listeners.add(listener)),
    removeListener: vi.fn((listener) => listeners.delete(listener)),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mediaQuery));

  return {
    mediaQuery,
    setMatches(nextMatches) {
      matches = nextMatches;
      for (const listener of listeners) {
        listener({ matches });
      }
    },
  };
}

describe('theme preference context', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.removeProperty('color-scheme');
    const themeColor = document.createElement('meta');
    themeColor.name = 'theme-color';
    themeColor.content = '#000000';
    document.head.append(themeColor);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('meta[name="theme-color"]')?.remove();
  });

  it('defaults to dark and applies the effective theme to the document', () => {
    renderTheme();

    expect(screen.getByText('Preference: dark')).toBeInTheDocument();
    expect(screen.getByText('Effective: dark')).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
  });

  it('restores a saved light preference', () => {
    localStorage.setItem('ed:theme:v1', 'light');

    renderTheme();

    expect(screen.getByText('Preference: light')).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#F5F5F7');
  });

  it('follows operating-system changes only while system preference is selected', async () => {
    const media = mockMediaQuery(false);
    const actor = userEvent.setup();

    const { unmount } = renderTheme();
    await actor.click(screen.getByRole('button', { name: 'Use system' }));

    expect(screen.getByText('Preference: system')).toBeInTheDocument();
    expect(screen.getByText('Effective: light')).toBeInTheDocument();
    expect(localStorage.getItem('ed:theme:v1')).toBe('system');

    act(() => media.setMatches(true));
    expect(screen.getByText('Effective: dark')).toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Toggle theme' }));
    act(() => media.setMatches(false));
    expect(screen.getByText('Preference: light')).toBeInTheDocument();
    expect(screen.getByText('Effective: light')).toBeInTheDocument();
    unmount();
    expect(media.mediaQuery.removeEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    );
  });

  it('falls back to dark for invalid or unreadable preferences', () => {
    localStorage.setItem('ed:theme:v1', 'neon');
    const { unmount } = renderTheme();
    expect(screen.getByText('Preference: dark')).toBeInTheDocument();
    unmount();

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    renderTheme();
    expect(screen.getByText('Preference: dark')).toBeInTheDocument();
  });
});
