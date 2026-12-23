import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { AppRoutes } from '../App';

export const studentUser = {
  id: 'user-student',
  full_name: 'Ada Student',
  email: 'ada@example.com',
  username: 'ada',
  role: 'student',
  tier: 'standard',
};

export const sampleCourse = {
  id: 'course-cos101',
  code: 'COS 101',
  title: 'COS 101',
  status: 'active',
  sort_order: 1,
  is_enrolled: true,
  on_waitlist: false,
  resource_count: 2,
  video_count: 1,
};

export const sampleResource = {
  id: 'resource-lecture-notes',
  course_id: sampleCourse.id,
  title: 'Lecture notes',
  description: 'Week one notes',
  resource_type: 'notes',
  semester: 'First',
  academic_session: '2026/2027',
  is_verified: true,
  is_published: true,
};

export function jsonResponse(body, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function mockAuthenticatedApi(user = studentUser, handler = async () => jsonResponse({})) {
  localStorage.setItem('ed:auth-token:v1', 'dashboard-test-token');

  fetch.mockImplementation(async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname === '/api/auth/me') {
      return jsonResponse({ user });
    }

    return handler(url, options);
  });

  return fetch;
}

export function renderDashboard(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}
