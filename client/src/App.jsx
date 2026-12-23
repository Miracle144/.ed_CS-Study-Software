import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import DashboardLayout from './layouts/DashboardLayout';
import DashboardHome from './pages/DashboardPages';
import AdminPage from './pages/AdminPage';
import CourseDetailPage from './pages/CourseDetailPage';
import CoursesPage from './pages/CoursesPage';
import LibraryPage from './pages/LibraryPage';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import NotesPage from './pages/NotesPage';
import RegisterPage from './pages/RegisterPage';
import UpdatesPage from './pages/UpdatesPage';

function ProtectedRoute() {
  const { user, loading, error, retryRestore } = useAuth();

  if (loading) {
    return (
      <main className="session-state" role="status">
        Restoring your session…
      </main>
    );
  }

  if (error) {
    return (
      <main className="session-state">
        <h1>We couldn’t restore your session</h1>
        <p>{error.message}</p>
        <button className="button button-primary" type="button" onClick={retryRestore}>
          Try again
        </button>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

function AdminRoute() {
  const { user } = useAuth();
  return user?.role === 'admin' || user?.role === 'content_manager'
    ? <AdminPage />
    : <Navigate to="/dashboard" replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<DashboardHome />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/:code" element={<CourseDetailPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="notes" element={<NotesPage />} />
          <Route path="updates" element={<UpdatesPage />} />
          <Route path="admin" element={<AdminRoute />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
