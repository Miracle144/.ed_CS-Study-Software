import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import DashboardLayout from './layouts/DashboardLayout';
import DashboardHome, {
  AdminPanelPage,
  DashboardSectionPage,
} from './pages/DashboardPages';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';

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
  return user?.role === 'admin'
    ? <AdminPanelPage />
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
          <Route path="courses" element={<DashboardSectionPage title="Courses" />} />
          <Route path="library" element={<DashboardSectionPage title="Learning Library" />} />
          <Route path="notes" element={<DashboardSectionPage title="My Notes" />} />
          <Route path="updates" element={<DashboardSectionPage title="Updates" />} />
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
