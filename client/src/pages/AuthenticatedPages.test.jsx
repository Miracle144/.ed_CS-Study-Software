import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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
            {
              ...sampleCourse,
              id: 'course-phy107',
              code: 'PHY 107',
              title: 'General Physics Practical I',
              status: 'coming_soon',
            },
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

    expect(await screen.findByRole('heading', { name: 'Courses Overview' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'COS 101' })).toBeInTheDocument();
    expect(screen.getAllByText('Coming Soon')).toHaveLength(2);
    await actor.click(screen.getByRole('switch', { name: 'Waitlist notifications for PHY 107' }));

    expect(await screen.findByRole('switch', { name: 'Waitlist notifications for PHY 107' }))
      .toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('status')).toHaveTextContent('Waitlist updated');
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/courses/course-phy107/waitlist',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('searches and filters the catalog without changing the course API request', async () => {
    const courses = [
      { ...sampleCourse, title: 'Introduction to Computer Science' },
      {
        ...sampleCourse,
        id: 'course-sta111',
        code: 'STA 111',
        title: 'Probability & Statistics',
        sort_order: 2,
      },
      {
        ...sampleCourse,
        id: 'course-phy107',
        code: 'PHY 107',
        title: 'General Physics Practical I',
        status: 'coming_soon',
        sort_order: 3,
      },
    ];
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses });
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses');

    expect(await screen.findByRole('heading', { name: 'Introduction to Computer Science' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Probability & Statistics' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'General Physics Practical I' })).toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Active' }));
    expect(screen.getByRole('heading', { name: 'Introduction to Computer Science' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'General Physics Practical I' })).not.toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Coming Soon' }));
    expect(screen.getByRole('heading', { name: 'General Physics Practical I' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Introduction to Computer Science' })).not.toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'All Courses' }));
    await actor.type(screen.getByRole('searchbox', { name: 'Search courses' }), 'statistics');
    expect(screen.getByRole('heading', { name: 'Probability & Statistics' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Introduction to Computer Science' })).not.toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Coming Soon' }));
    expect(screen.getByRole('heading', { name: 'No courses match your filters' })).toBeInTheDocument();
  });

  it('disables the waitlist switch while its request is pending', async () => {
    let finishWaitlist;
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') {
        return jsonResponse({
          courses: [{
            ...sampleCourse,
            id: 'course-phy107',
            code: 'PHY 107',
            title: 'General Physics Practical I',
            status: 'coming_soon',
          }],
        });
      }
      if (url.pathname === '/api/courses/course-phy107/waitlist') {
        return new Promise((resolve) => {
          finishWaitlist = () => resolve(jsonResponse({ on_waitlist: true }));
        });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    renderDashboard('/dashboard/courses');

    const waitlistSwitch = await screen.findByRole('switch', {
      name: 'Waitlist notifications for PHY 107',
    });
    fireEvent.click(waitlistSwitch);

    expect(waitlistSwitch).toBeDisabled();
    expect(screen.getByText('Updating…')).toBeInTheDocument();
    await act(async () => finishWaitlist());
    await waitFor(() => expect(waitlistSwitch).toHaveAttribute('aria-checked', 'true'));
  });

  it('shows a waitlist request error without changing the current state', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') {
        return jsonResponse({
          courses: [{ ...sampleCourse, id: 'course-phy107', code: 'PHY 107', status: 'coming_soon' }],
        });
      }
      if (url.pathname === '/api/courses/course-phy107/waitlist') {
        return jsonResponse({ error: 'Waitlist unavailable' }, 503);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses');

    await actor.click(await screen.findByRole('switch', { name: 'Waitlist notifications for PHY 107' }));

    expect(await screen.findByText('Waitlist unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Waitlist notifications for PHY 107' }))
      .toHaveAttribute('aria-checked', 'false');
  });

  it('fetches a signed PDF URL and logs a resource open from course details', async () => {
    let activityBody;
    const popup = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup);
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
      if (url.pathname === `/api/resources/${sampleResource.id}/file`) {
        return jsonResponse({ url: 'https://storage.example/lecture.pdf?signature=temporary' });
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

    await waitFor(() => {
      expect(popup.location.href).toBe('https://storage.example/lecture.pdf?signature=temporary');
    });
    expect(activityBody).toEqual({ activity_type: 'opened' });
    expect(fetch).toHaveBeenCalledWith(
      `http://localhost:5000/api/resources/${sampleResource.id}/file`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: expect.any(String) }) }),
    );
  });

  it('shows past-question resources separately and preserves the resource and video tabs', async () => {
    const pastQuestion = {
      ...sampleResource,
      id: 'resource-past-questions',
      title: 'Past Question Pack',
      resource_type: ' past_questions ',
    };
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses/COS%20101') {
        return jsonResponse({
          course: sampleCourse,
          resources: [sampleResource, pastQuestion],
          videos: [{ id: 'video-1', title: 'Intro lecture', video_url: 'https://video.example/intro' }],
        });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses/COS%20101');
    await actor.click(await screen.findByRole('tab', { name: 'Past Questions' }));
    expect(await screen.findByRole('heading', { name: 'Past Question Pack' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lecture notes' })).not.toBeInTheDocument();

    await actor.click(screen.getByRole('tab', { name: 'Resources' }));
    expect(screen.getByRole('heading', { name: 'Lecture notes' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Past Question Pack' })).not.toBeInTheDocument();
    await actor.click(screen.getByRole('tab', { name: 'Videos' }));
    expect(screen.getByRole('link', { name: 'Intro lecture' })).toBeInTheDocument();
  });

  it('shows an empty state when a course has no past-question resources', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses/COS%20101') {
        return jsonResponse({ course: sampleCourse, resources: [sampleResource], videos: [] });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses/COS%20101');
    await actor.click(await screen.findByRole('tab', { name: 'Past Questions' }));

    expect(await screen.findByText('No past questions are available for this course yet.'))
      .toBeInTheDocument();
  });

  it('uses the course Tutor tab and shows a cited reply and remaining quota', async () => {
    let chatBody;
    mockAuthenticatedApi(studentUser, async (url, options = {}) => {
      if (url.pathname === '/api/courses/COS%20101') {
        return jsonResponse({
          course: sampleCourse,
          resources: [sampleResource],
          videos: [],
        });
      }
      if (url.pathname === '/api/tutor/usage') {
        return jsonResponse({ remainingToday: 20 });
      }
      if (url.pathname === '/api/tutor/chat') {
        chatBody = JSON.parse(options.body);
        return jsonResponse({
          reply: 'A loop repeats a set of instructions.',
          sources: [{ resourceId: sampleResource.id, title: sampleResource.title }],
          remainingToday: 19,
        });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses/COS%20101');
    const tutorTab = await screen.findByRole('tab', { name: 'Tutor' });
    expect(tutorTab).toHaveAttribute('id', 'course-tutor-tab');
    await actor.click(tutorTab);

    expect(await screen.findByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'course-tutor-tab');
    expect(await screen.findByText('Daily messages left: 20')).toBeInTheDocument();
    await actor.selectOptions(screen.getByRole('combobox', { name: 'PDF context' }), sampleResource.id);
    await actor.click(screen.getByRole('button', { name: 'Explain' }));

    expect(await screen.findByText('A loop repeats a set of instructions.')).toBeInTheDocument();
    expect(screen.getByText('Source: Lecture notes')).toBeInTheDocument();
    expect(await screen.findByText('Daily messages left: 19')).toBeInTheDocument();
    expect(chatBody).toMatchObject({
      courseId: sampleCourse.id,
      resourceId: sampleResource.id,
    });
    expect(chatBody.message).toMatch(/explain/i);
    expect(chatBody.history).toEqual([]);
  });

  it('shows the tutor daily-limit response without losing the student message', async () => {
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses/COS%20101') {
        return jsonResponse({ course: sampleCourse, resources: [], videos: [] });
      }
      if (url.pathname === '/api/tutor/usage') {
        return jsonResponse({ remainingToday: 0 });
      }
      if (url.pathname === '/api/tutor/chat') {
        return jsonResponse({ error: "You've reached today's AI Tutor limit. Try again tomorrow." }, 429);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/courses/COS%20101');
    await actor.click(await screen.findByRole('tab', { name: 'Tutor' }));
    await actor.click(await screen.findByRole('button', { name: 'Quiz me' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/try again tomorrow/i);
    expect(screen.getByText('Daily messages left: 0')).toBeInTheDocument();
    expect(screen.getByText(/Quiz me on this course material/)).toBeInTheDocument();
  });

  it('opens a signed PDF from the library and records opened and completed activities', async () => {
    const activityTypes = [];
    const popup = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup);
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
      if (url.pathname === `/api/resources/${sampleResource.id}/file`) {
        return jsonResponse({ url: 'https://storage.example/library.pdf' });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    await actor.type(screen.getByRole('searchbox', { name: 'Search library' }), 'week one');
    expect(await screen.findByRole('heading', { name: 'Lecture notes' })).toBeInTheDocument();

    await actor.click(screen.getByRole('button', { name: 'Open Lecture notes' }));
    await waitFor(() => expect(popup.location.href).toBe('https://storage.example/library.pdf'));
    await actor.click(screen.getByRole('button', { name: 'Mark Lecture notes completed' }));

    expect(await screen.findByRole('button', { name: 'Completed: Lecture notes' })).toBeInTheDocument();
    expect(activityTypes).toEqual(['opened', 'completed']);
  });

  it('shows a file-access error and closes the reserved tab when signing fails', async () => {
    const popup = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mockAuthenticatedApi(studentUser, async (url) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
      if (url.pathname === `/api/resources/${sampleResource.id}/file`) {
        return jsonResponse({ error: 'File access failed' }, 502);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });

    const actor = userEvent.setup();
    renderDashboard('/dashboard/library');
    await actor.click(await screen.findByRole('button', { name: 'Open Lecture notes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('File access failed');
    expect(popup.close).toHaveBeenCalledOnce();
    expect(popup.location.href).toBe('');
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
      if (url.pathname === '/api/resources') return jsonResponse({ resources: [sampleResource] });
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

    expect(await screen.findByRole('heading', { name: 'Notes' })).toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'New Note' }));
    await actor.type(screen.getByRole('textbox', { name: 'Note title' }), 'Revision');
    await actor.type(screen.getByRole('textbox', { name: 'Note content' }), 'Binary trees');
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Course' }), sampleCourse.id);
    await actor.click(screen.getByRole('button', { name: 'Save note' }));

    expect(await screen.findByRole('button', { name: 'Select note: Revision' }))
      .toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Select note: Revision' }));
    const content = screen.getByRole('textbox', { name: 'Note content' });
    await actor.clear(content);
    await actor.type(content, 'Updated binary trees');
    await actor.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(content).toHaveValue('Updated binary trees'));

    await actor.click(screen.getByRole('button', { name: 'Delete Revision' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Select note: Revision' }))
        .not.toBeInTheDocument();
    });
    expect(requests.map(({ method }) => method))
      .toEqual(['GET', 'GET', 'GET', 'POST', 'PATCH', 'DELETE']);
  }, 10000);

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
    const pdf = new window.File(['%PDF-1.7'], 'exam guide.pdf', { type: 'application/pdf' });
    mockAuthenticatedApi(manager, async (url, options = {}) => {
      if (url.pathname === '/api/courses') return jsonResponse({ courses: [sampleCourse] });
      if (url.pathname === '/api/resources' && options.method === 'POST') {
        submitted.push({ path: url.pathname, body: options.body });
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
    await actor.upload(screen.getByLabelText('PDF file'), pdf);
    expect(screen.getByText(/exam guide\.pdf/)).toBeInTheDocument();
    expect(screen.getByText(/8 bytes/)).toBeInTheDocument();
    fireEvent.submit(screen.getByRole('button', { name: 'Publish resource' }).closest('form'));
    expect(await screen.findByRole('status')).toHaveTextContent('Resource uploaded');
    expect(screen.queryByText('Resource published.')).not.toBeInTheDocument();

    await actor.click(screen.getByRole('tab', { name: 'Post Announcement' }));
    await actor.type(screen.getByRole('textbox', { name: 'Announcement title' }), 'Lab update');
    await actor.type(screen.getByRole('textbox', { name: 'Announcement body' }), 'The lab moved to Friday.');
    await actor.click(screen.getByRole('button', { name: 'Post announcement' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Announcement posted');
    });

    expect(submitted).toHaveLength(2);
    expect(submitted[0].body).toBeInstanceOf(FormData);
    expect(submitted[0].body.get('course_id')).toBe(sampleCourse.id);
    expect(submitted[0].body.get('title')).toBe('Exam guide');
    expect(submitted[0].body.get('resource_type')).toBe('past_questions');
    expect(submitted[0].body.get('file').name).toBe('exam guide.pdf');
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/resources',
      expect.objectContaining({
        method: 'POST',
        body: expect.any(FormData),
        headers: expect.not.objectContaining({ 'Content-Type': expect.anything() }),
      }),
    );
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
