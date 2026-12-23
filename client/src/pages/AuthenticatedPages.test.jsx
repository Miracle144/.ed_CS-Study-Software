import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  jsonResponse,
  mockAuthenticatedApi,
  renderDashboard,
  sampleCourse,
  sampleResource,
  studentUser,
} from '../test/dashboardTestUtils';

describe('authenticated study pages', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the course catalog and toggles the coming-soon waitlist', async () => {
    mockAuthenticatedApi(studentUser, async (url, options) => {
      if (url.pathname === '/api/courses' && options.method !== 'POST') {
        return jsonResponse({
          courses: [
            sampleCourse,
            { ...sampleCourse, id: 'course-phy107', code: 'PHY 107', status: 'coming_soon' },
          ],
        });
      }
      if (url.pathname === '/api/courses/course-phy107/waitlist') {
        return jsonResponse({ on_waitlist: true });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses');

    expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'COS 101' })).toBeInTheDocument();
    expect(screen.getByText('Coming Soon')).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Notify Me' }));

    expect(await screen.findByRole('button', { name: 'Leave waitlist' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/courses/course-phy107/waitlist',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('logs a resource open from course details and shows a metadata preview', async () => {
    let activityBody;
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses/COS%20101') {
        return jsonResponse({
          course: sampleCourse,
          resources: [sampleResource],
          videos: [{ id: 'video-1', title: 'Intro lecture', video_url: 'https://video.example/intro' }],
        });
      }
      if (url.pathname === `/api/resources/${sampleResource.id}/activity`) {
        activityBody = JSON.parse(options.body);
        return jsonResponse({ activity: { activity_type: 'opened' } }, 201);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses/COS%20101');

    expect(await screen.findByRole('heading', { name: 'COS 101' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Resources' })).toBeInTheDocument();
    await actor.click(screen.getByRole('tab', { name: 'Videos' }));
    expect(screen.getByRole('link', { name: 'Intro lecture' })).toHaveAttribute(
      'href',
      'https://video.example/intro',
    );
    await actor.click(screen.getByRole('tab', { name: 'Resources' }));
    await actor.click(screen.getByRole('button', { name: 'Open Lecture notes' }));

    expect(await screen.findByRole('dialog', { name: 'Resource preview' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('Week one notes')).toBeInTheDocument();
    expect(activityBody).toEqual({ activity_type: 'opened' });
  });

  it('filters library resources and records opened and completed activities', async () => {
    const activityTypes = [];
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses') {
        return jsonResponse({ courses: [sampleCourse] });
      }
      if (url.pathname === '/api/resources') {
        return jsonResponse({ resources: [sampleResource] });
      }
      if (url.pathname === `/api/resources/${sampleResource.id}/activity`) {
        activityTypes.push(JSON.parse(options.body).activity_type);
        return jsonResponse({ activity: {} }, 201);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');

    expect(await screen.findByRole('heading', { name: 'Learning Library' })).toBeInTheDocument();
    await actor.type(screen.getByRole('textbox', { name: 'Search resources' }), 'binary');
    await actor.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/resources?q=binary'),
        expect.anything(),
      );
    });

    await actor.click(screen.getByRole('button', { name: 'Open Lecture notes' }));
    expect(await screen.findByRole('dialog', { name: 'Resource preview' })).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Mark Lecture notes completed' }));

    expect(await screen.findByRole('button', { name: 'Completed: Lecture notes' })).toBeInTheDocument();
    expect(activityTypes).toEqual(['opened', 'completed']);
  });

  it('creates, edits, and deletes notes through the Notes API', async () => {
    const note = {
      id: 'note-1',
      user_id: studentUser.id,
      course_id: sampleCourse.id,
      title: 'Revision',
      content: 'Binary trees',
    };
    let savedNote = null;
    const requests = [];
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      requests.push({ path: url.pathname, method: options.method || 'GET' });
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/notes' && !options.method) {
        return jsonResponse({ notes: savedNote ? [savedNote] : [] });
      }
      if (url.pathname === '/api/notes' && options.method === 'POST') {
        savedNote = { ...note, ...JSON.parse(options.body) };
        return jsonResponse({ note: savedNote }, 201);
      }
      if (url.pathname === `/api/notes/${note.id}` && options.method === 'PATCH') {
        savedNote = { ...savedNote, ...JSON.parse(options.body) };
        return jsonResponse({ note: savedNote });
      }
      if (url.pathname === `/api/notes/${note.id}` && options.method === 'DELETE') {
        savedNote = null;
        return jsonResponse(null, 204);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const actor = userEvent.setup();
    renderDashboard('/dashboard/notes');

    expect(await screen.findByRole('heading', { name: 'My Notes' })).toBeInTheDocument();
    await actor.type(screen.getByRole('textbox', { name: 'Note title' }), 'Revision');
    await actor.type(screen.getByRole('textbox', { name: 'Note content' }), 'Binary trees');
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Course (optional)' }), sampleCourse.id);
    await actor.click(screen.getByRole('button', { name: 'Save note' }));

    expect(await screen.findByText('Revision')).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Edit Revision' }));
    const content = screen.getByRole('textbox', { name: 'Note content' });
    await actor.clear(content);
    await actor.type(content, 'Updated binary trees');
    await actor.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Updated binary trees')).toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Delete Revision' }));
    await waitFor(() => expect(screen.queryByText('Revision')).not.toBeInTheDocument());
    expect(requests.map(({ method }) => method)).toEqual(['GET', 'GET', 'POST', 'PATCH', 'DELETE']);
  });

  it('marks an unread announcement read only after the API confirms it', async () => {
    const announcement = {
      id: 'announcement-1',
      title: 'Schedule update',
      body: 'The lab moved to Friday.',
      is_read: false,
    };
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/announcements' && !options.method) {
        return jsonResponse({ announcements: [announcement] });
      }
      if (url.pathname === `/api/announcements/${announcement.id}/read`) {
        return jsonResponse({ is_read: true });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/updates');

    expect(await screen.findByText('Schedule update')).toBeInTheDocument();
    expect(screen.getByText('Unread')).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Mark as read: Schedule update' }));

    expect(await screen.findByText('Read')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      `http://localhost:5000/api/announcements/${announcement.id}/read`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('lets content managers publish resources and announcements but hides founder tools', async () => {
    const manager = { ...studentUser, role: 'content_manager' };
    const submitted = [];
    mockAuthenticatedApi(manager, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources' && options.method === 'POST') {
        submitted.push({ path: url.pathname, body: JSON.parse(options.body) });
        return jsonResponse({ resource: { id: 'new-resource', title: 'Exam guide' } }, 201);
      }
      if (url.pathname === '/api/announcements' && options.method === 'POST') {
        submitted.push({ path: url.pathname, body: JSON.parse(options.body) });
        return jsonResponse({ announcement: { id: 'new-announcement' } }, 201);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/admin');

    expect(await screen.findByRole('heading', { name: 'Admin Panel' })).toBeInTheDocument();
    expect(screen.getByLabelText('Dashboard navigation')).toHaveTextContent('Admin Panel');
    expect(screen.queryByRole('tab', { name: 'Founder Verification' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Publish Resource' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Post Announcement' })).toBeInTheDocument();

    await screen.findByRole('option', { name: 'COS 101' });
    await actor.type(screen.getByRole('textbox', { name: 'Resource title' }), 'Exam guide');
    await actor.type(screen.getByRole('textbox', { name: 'Resource type' }), 'past_questions');
    await actor.type(screen.getByRole('textbox', { name: 'Academic session' }), '2026/2027');
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Course' }), sampleCourse.id);
    await actor.type(screen.getByRole('textbox', { name: 'Semester' }), 'First');
    await actor.type(screen.getByRole('textbox', { name: 'R2 object key' }), 'cos101/exam.pdf');
    await actor.click(screen.getByRole('button', { name: 'Publish resource' }));
    expect(await screen.findByText('Resource published.')).toBeInTheDocument();

    await actor.click(screen.getByRole('tab', { name: 'Post Announcement' }));
    await actor.type(screen.getByRole('textbox', { name: 'Announcement title' }), 'Lab update');
    await actor.type(screen.getByRole('textbox', { name: 'Announcement body' }), 'The lab moved to Friday.');
    await actor.click(screen.getByRole('button', { name: 'Post announcement' }));
    expect(await screen.findByText('Announcement posted.')).toBeInTheDocument();

    expect(submitted).toHaveLength(2);
    expect(submitted[0].body).toMatchObject({
      course_id: sampleCourse.id,
      title: 'Exam guide',
      resource_type: 'past_questions',
      r2_object_key: 'cos101/exam.pdf',
    });
    expect(submitted[1].body).toMatchObject({
      title: 'Lab update',
      body: 'The lab moved to Friday.',
    });
  });

  it('restricts admin routes to permitted roles and wires founder verification', async () => {
    const admin = { ...studentUser, role: 'admin' };
    const selectedUser = {
      id: 'user-target',
      full_name: 'Sam Student',
      email: 'sam@example.com',
      username: 'sam',
      role: 'student',
      tier: 'free',
    };
    let confirmationBody;
    mockAuthenticatedApi(admin, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/admin/founders/audit') return jsonResponse({ audit_log: [] });
      if (url.pathname === '/api/admin/users') return jsonResponse({ users: [selectedUser] });
      if (url.pathname === '/api/admin/founders/confirm') {
        confirmationBody = JSON.parse(options.body);
        return jsonResponse({ user: { ...selectedUser, tier: 'founder' }, audit_log: {} });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/admin');

    expect(await screen.findByRole('tab', { name: 'Founder Verification' })).toBeInTheDocument();
    await actor.type(screen.getByRole('textbox', { name: 'Search users' }), 'sam');
    await actor.click(screen.getByRole('button', { name: 'Search users' }));
    await actor.click(await screen.findByRole('button', { name: 'Select Sam Student' }));
    await actor.type(screen.getByRole('textbox', { name: 'Payment reference' }), 'receipt-1');
    await actor.click(screen.getByRole('button', { name: 'Confirm founder' }));

    expect(await screen.findByText('Founder access granted.')).toBeInTheDocument();
    expect(confirmationBody).toEqual({ user_id: selectedUser.id, payment_ref: 'receipt-1' });

    const student = { ...studentUser, role: 'student' };
    cleanup();
    mockAuthenticatedApi(student, async () => jsonResponse({ courses: [] }));
    renderDashboard('/dashboard/admin');
    expect(await screen.findByRole('heading', { name: 'Your study space' })).toBeInTheDocument();
  });
});
