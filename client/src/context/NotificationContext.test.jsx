import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider } from './NotificationContext';
import useNotification from './useNotification';

function NotificationControls() {
  const notify = useNotification();

  return (
    <>
      <button
        onClick={() => notify({ title: 'Note saved', description: 'Binary trees' })}
        type="button"
      >
        Show note saved
      </button>
      <button
        onClick={() => notify({
          title: 'Resource uploaded',
          description: 'Exam guide.pdf',
          kind: 'update',
        })}
        type="button"
      >
        Show resource uploaded
      </button>
    </>
  );
}

describe('global notifications', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('replaces the visible notification and restarts its dismissal timer', async () => {
    vi.useFakeTimers();
    render(
      <NotificationProvider>
        <NotificationControls />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show note saved' }));
    expect(screen.getByRole('status')).toHaveTextContent('Note saved');
    fireEvent.click(screen.getByRole('button', { name: 'Show resource uploaded' }));
    expect(screen.getByRole('status')).toHaveTextContent('Resource uploaded');
    expect(screen.getByText('.ed')).toBeInTheDocument();
    expect(screen.queryByText('Note saved')).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(3999));
    expect(screen.getByRole('status')).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('dismisses by button or an upward touch gesture', () => {
    render(
      <NotificationProvider>
        <NotificationControls />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show note saved' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show note saved' }));
    const banner = screen.getByRole('status');
    fireEvent.touchStart(banner, { changedTouches: [{ clientY: 120 }] });
    fireEvent.touchEnd(banner, { changedTouches: [{ clientY: 70 }] });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
