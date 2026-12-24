import { useState } from 'react';
import {
  BookOpen,
  House,
  LibraryBig,
  LogOut,
  Moon,
  NotebookPen,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const dashboardTabs = [
  { label: 'Home', to: '/dashboard', icon: House, end: true },
  { label: 'Courses', to: '/dashboard/courses', icon: BookOpen },
  { label: 'Library', to: '/dashboard/library', icon: LibraryBig },
  { label: 'Notes', to: '/dashboard/notes', icon: NotebookPen },
  { label: 'Settings', to: '/dashboard/settings', icon: Settings },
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
  const { effectiveTheme, toggleTheme } = useTheme();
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
          <div className="dashboard-profile-user">
            <span aria-hidden="true" className="profile-monogram">
              {(user.full_name || user.username || '.e').slice(0, 1).toUpperCase()}
            </span>
            <div className="profile-details">
              <span className="profile-name">{user.full_name || user.username}</span>
              <TierBadge tier={user.tier} />
            </div>
          </div>
          <button
            aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={effectiveTheme === 'dark'}
            className="theme-toggle"
            onClick={toggleTheme}
            type="button"
          >
            {effectiveTheme === 'dark'
              ? <Moon aria-hidden="true" size={15} />
              : <Sun aria-hidden="true" size={15} />}
            <span>{effectiveTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            <span aria-hidden="true" className="theme-toggle-track">
              <span className="theme-toggle-thumb" />
            </span>
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-leading">
            <Brand />
            <span className="dashboard-department">Computer Science Department</span>
          </div>
          <div className="dashboard-topbar-actions">
            {(user.role === 'admin' || user.role === 'content_manager') && (
              <NavLink className="admin-shortcut" to="/dashboard/admin">
                <Shield aria-hidden="true" size={16} />
                Admin Panel
              </NavLink>
            )}
            <span aria-hidden="true" className="dashboard-mobile-avatar">
              {(user.full_name || user.username || '.e').slice(0, 1).toUpperCase()}
            </span>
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
