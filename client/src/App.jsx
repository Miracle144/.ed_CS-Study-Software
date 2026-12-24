import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { NotificationProvider } from './context/NotificationContext';
import SplashScreen from './components/SplashScreen';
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
import SettingsPage from './pages/SettingsPage';
import UpdatesPage from './pages/UpdatesPage';

function ProtectedRoute() {
  const { user, loading, error, retryRestore } = useAuth();

  if (loading) {
    return <SplashScreen />;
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

function AppStartup() {
  const { loading } = useAuth();

  useEffect(() => {
    if (loading) return undefined;

    const splash = document.getElementById('startup-splash');
    if (!splash) return undefined;

    const removeSplash = () => splash.remove();
    splash.classList.add('startup-splash-fading');
    splash.addEventListener('transitionend', removeSplash, { once: true });
    const timeoutId = window.setTimeout(removeSplash, 350);

    return () => {
      window.clearTimeout(timeoutId);
      splash.removeEventListener('transitionend', removeSplash);
    };
  }, [loading]);

  return loading ? <SplashScreen /> : <AppRoutes />;
}

export function AppRoutes() {
  return (
    <ThemeProvider>
      <NotificationProvider>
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
              <Route path="settings" element={<SettingsPage />} />
              <Route path="admin" element={<AdminRoute />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </NotificationProvider>
    </ThemeProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppStartup />
      </BrowserRouter>
    </AuthProvider>
  );
}
