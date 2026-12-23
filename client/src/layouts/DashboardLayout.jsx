import { useState } from 'react';
import {
  Bell,
  BookOpen,
  House,
  LibraryBig,
  LogOut,
  NotebookPen,
  Shield,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand';
import { useAuth } from '../context/AuthContext';

const dashboardTabs = [
  { label: 'Home', to: '/dashboard', icon: House, end: true },
  { label: 'Courses', to: '/dashboard/courses', icon: BookOpen },
  { label: 'Library', to: '/dashboard/library', icon: LibraryBig },
  { label: 'Notes', to: '/dashboard/notes', icon: NotebookPen },
  { label: 'Updates', to: '/dashboard/updates', icon: Bell },
];

function NavigationLinks() {
  const { user } = useAuth();

  return (
    <>
      {dashboardTabs.map(({ label, to, icon: Icon, end }) => (
        <NavLink
          className={({ isActive }) => `dashboard-nav-link${isActive ? ' dashboard-nav-active' : ''}`}
          end={end}
          key={label}
          to={to}
        >
          <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
          <span>{label}</span>
        </NavLink>
      ))}
      {(user.role === 'admin' || user.role === 'content_manager') && (
        <NavLink
          className={({ isActive }) => `dashboard-nav-link${isActive ? ' dashboard-nav-active' : ''}`}
          to="/dashboard/admin"
        >
          <Shield aria-hidden="true" size={18} strokeWidth={1.8} />
          <span>Admin Panel</span>
        </NavLink>
      )}
    </>
  );
}

function TierBadge({ tier }) {
  const badgeLabel = tier === 'founder'
    ? 'Founder'
    : tier === 'standard'
      ? 'Standard'
      : 'Free';

  return <span className={`tier-badge tier-badge-${tier || 'free'}`}>{badgeLabel}</span>;
}

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState('');

  function handleLogout() {
    try {
      logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(error.message);
    }
  }

  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <nav aria-label="Dashboard navigation" className="dashboard-nav">
          <NavigationLinks />
        </nav>
        <div className="dashboard-profile">
          <span aria-hidden="true" className="profile-monogram">
            {(user.full_name || user.username || '.e').slice(0, 1).toUpperCase()}
          </span>
          <div className="profile-details">
            <span className="profile-name">{user.full_name || user.username}</span>
            <TierBadge tier={user.tier} />
          </div>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <span className="dashboard-department">Computer Science Department</span>
          <div className="dashboard-topbar-actions">
            {(user.role === 'admin' || user.role === 'content_manager') && (
              <NavLink className="admin-shortcut" to="/dashboard/admin">
                <Shield aria-hidden="true" size={16} />
                Admin Panel
              </NavLink>
            )}
            <button className="sign-out-button" onClick={handleLogout} type="button">
              <LogOut aria-hidden="true" size={16} />
              Sign Out
            </button>
          </div>
        </header>
        {logoutError && <p className="dashboard-action-error" role="alert">{logoutError}</p>}
        <div className="dashboard-content">
          <Outlet />
        </div>
      </main>

      <nav aria-label="Mobile dashboard navigation" className="dashboard-bottom-nav">
        <NavigationLinks />
      </nav>
    </div>
  );
}
