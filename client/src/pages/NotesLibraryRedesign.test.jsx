import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  jsonResponse,
  mockAuthenticatedApi,
  renderDashboard,
  sampleCourse,
  sampleResource,
  studentUser,
} from '../test/dashboardTestUtils';

describe('Notes and Library redesign', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('filters past questions from the existing resource collection', async () => {
    const resources = [
      sampleResource,
      {
        ...sampleResource,
        id: 'resource-past-questions',
        title: 'Past Question Pack',
        resource_type: 'past_questions',
      },
    ];
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Lecture notes' })).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Past Questions' }));

    expect(await screen.findByRole('heading', { name: 'Past Question Pack' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lecture notes' })).not.toBeInTheDocument();
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/api/resources')))
      .toHaveLength(1);
  });

  it('paginates the filtered resource collection and reports the visible count', async () => {
    const resources = Array.from({ length: 13 }, (_, index) => ({
      ...sampleResource,
      id: `resource-${index + 1}`,
      title: `Resource ${index + 1}`,
    }));
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');

    expect(await screen.findByRole('heading', { name: 'Resource 1' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1–12 of 13 resources')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resource 13' })).not.toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByRole('heading', { name: 'Resource 13' })).toBeInTheDocument();
    expect(screen.getByText('Showing 13–13 of 13 resources')).toBeInTheDocument();
  });

  it('focuses library search on Ctrl+K without changing the route', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    renderDashboard('/dashboard/library');
    const search = await screen.findByRole('searchbox', { name: 'Search library' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    expect(search).toHaveFocus();
    expect(window.location.pathname).toBe('/');
  });

  it('shows the upload shortcut only to authorized publishing roles', async () => {
    const manager = { ...studentUser, role: 'content_manager' };
    const handler = async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      throw new Error(`Unexpected request: ${url.pathname}`);
    };

    mockAuthenticatedApi(manager, handler);
    const { unmount } = renderDashboard('/dashboard/library');
    expect(await screen.findByRole('link', { name: 'Upload PDF' })).toHaveAttribute(
      'href',
      '/dashboard/admin',
    );
    unmount();

    mockAuthenticatedApi(studentUser, handler);
    renderDashboard('/dashboard/library');
    await screen.findByRole('heading', { name: 'Library' });
    expect(screen.queryByRole('link', { name: 'Upload PDF' })).not.toBeInTheDocument();
  });

  it('downloads a resource with attachment disposition and records downloaded activity', async () => {
    const activityTypes = [];
    const popup = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      if (url.pathname === `/api/resources/${sampleResource.id}/file`) {
        expect(url.searchParams.get('download')).toBe('true');
        return jsonResponse({ url: 'https://storage.example/lecture.pdf?attachment=1' });
      }
      if (url.pathname === `/api/resources/${sampleResource.id}/activity`) {
        activityTypes.push(JSON.parse(options.body).activity_type);
        return jsonResponse({ activity: {} }, 201);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');
    await actor.click(await screen.findByRole('button', { name: 'Download Lecture notes' }));

    await waitFor(() => {
      expect(popup.location.href).toBe('https://storage.example/lecture.pdf?attachment=1');
    });
    expect(activityTypes).toEqual(['downloaded']);
  });

  it('offers an AI Tutor link that selects the current PDF in its course', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') {
        return jsonResponse({ resources: [sampleResource] });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    renderDashboard('/dashboard/library');
    const askTutor = await screen.findByRole('link', { name: 'Ask AI Tutor: Lecture notes' });

    expect(askTutor).toHaveAttribute(
      'href',
      `/dashboard/courses/${encodeURIComponent(sampleCourse.code)}?tab=tutor&resourceId=${sampleResource.id}`,
    );
  });

  it('opens the course Tutor tab with the requested PDF selected from the URL', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === `/api/courses/${encodeURIComponent(sampleCourse.code)}`) {
        return jsonResponse({
          course: sampleCourse,
          resources: [sampleResource],
          videos: [],
        });
      }
      if (url.pathname === '/api/tutor/usage') return jsonResponse({ remainingToday: 20 });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    renderDashboard(
      `/dashboard/courses/${encodeURIComponent(sampleCourse.code)}?tab=tutor&resourceId=${sampleResource.id}`,
    );

    expect(await screen.findByRole('tab', { name: 'Tutor' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await screen.findByRole('combobox', { name: 'PDF context' }))
      .toHaveValue(sampleResource.id);
    expect(fetch.mock.calls.some(([url, options]) => (
      String(url).includes('/api/tutor/chat') && options?.method === 'POST'
    ))).toBe(false);
  });

  it('creates a course/resource-linked note and inserts Markdown from the toolbar', async () => {
    let savedNote;
    let submittedBody;
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      if (url.pathname === '/api/notes' && !options.method) {
        return jsonResponse({ notes: savedNote ? [savedNote] : [] });
      }
      if (url.pathname === '/api/notes' && options.method === 'POST') {
        submittedBody = JSON.parse(options.body);
        savedNote = {
          id: 'note-created',
          ...submittedBody,
          updated_at: '2026-12-24T10:00:00.000Z',
        };
        return jsonResponse({ note: savedNote }, 201);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/notes');

    expect(await screen.findByRole('heading', { name: 'Notes' })).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'New Note' }));
    await actor.type(screen.getByRole('textbox', { name: 'Note title' }), 'Binary trees');
    const content = screen.getByRole('textbox', { name: 'Note content' });
    fireEvent.change(content, { target: { value: 'Binary trees' } });
    content.setSelectionRange(0, 'Binary trees'.length);
    await actor.click(screen.getByRole('button', { name: 'Bold' }));
    expect(content).toHaveValue('**Binary trees**');

    await actor.selectOptions(screen.getByRole('combobox', { name: 'Course' }), sampleCourse.id);
    await actor.selectOptions(
      screen.getByRole('combobox', { name: 'Linked resource' }),
      sampleResource.id,
    );
    await actor.click(screen.getByRole('button', { name: 'Save note' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Note saved');
    expect(submittedBody).toMatchObject({
      title: 'Binary trees',
      content: '**Binary trees**',
      course_id: sampleCourse.id,
      resource_id: sampleResource.id,
    });
  });

  it('uses mobile master-detail navigation for notes', async () => {
    const note = {
      id: 'note-mobile',
      user_id: studentUser.id,
      course_id: sampleCourse.id,
      resource_id: sampleResource.id,
      title: 'Mobile revision',
      content: 'Review the key definitions.',
      updated_at: '2026-12-24T10:00:00.000Z',
    };
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      if (url.pathname === '/api/notes') return jsonResponse({ notes: [note] });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/notes');

    expect(await screen.findByRole('button', { name: 'Select note: Mobile revision' }))
      .toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Note content' })).not.toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Select note: Mobile revision' }));
    expect(await screen.findByRole('textbox', { name: 'Note content' }))
      .toHaveValue('Review the key definitions.');

    await actor.click(screen.getByRole('button', { name: 'Back to Notes' }));
    expect(screen.getByRole('button', { name: 'Select note: Mobile revision' }))
      .toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Note content' })).not.toBeInTheDocument();
  });

  it('summarizes the full note and inserts the result only after confirmation', async () => {
    const note = {
      id: 'note-summary',
      user_id: studentUser.id,
      course_id: sampleCourse.id,
      title: 'Revision',
      content: 'Important note content to summarize.',
    };
    let summaryBody;
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      if (url.pathname === '/api/notes') return jsonResponse({ notes: [note] });
      if (url.pathname === '/api/tutor/summarize-note') {
        summaryBody = JSON.parse(options.body);
        return jsonResponse({
          summary: 'A concise summary.',
          remainingToday: 19,
        });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/notes');
    await actor.click(await screen.findByRole('button', { name: 'Select note: Revision' }));
    await actor.click(screen.getByRole('button', { name: 'AI summarize' }));

    expect(await screen.findByText('A concise summary.')).toBeInTheDocument();
    expect(summaryBody).toEqual({
      title: 'Revision',
      content: 'Important note content to summarize.',
    });
    expect(screen.getByRole('textbox', { name: 'Note content' }))
      .toHaveValue('Important note content to summarize.');
    await actor.click(screen.getByRole('button', { name: 'Insert summary' }));
    expect(screen.getByRole('textbox', { name: 'Note content' }))
      .toHaveValue('A concise summary.');
  });
});
