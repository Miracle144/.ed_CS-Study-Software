import { useState } from 'react';
import {
  Atom,
  Bell,
  BookOpen,
  Braces,
  ChartNoAxesColumnIncreasing,
  Code2,
  LockKeyhole,
  Menu,
  Moon,
  NotebookPen,
  Sigma,
  Sun,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import Brand from '../components/Brand';
import { useTheme } from '../context/useTheme';

const courses = [
  { code: 'COS 101', icon: Code2, tone: 'blue' },
  { code: 'COS 103', icon: Braces, tone: 'cyan' },
  { code: 'STA 111', icon: ChartNoAxesColumnIncreasing, tone: 'violet' },
  { code: 'MTH 101', icon: Sigma, tone: 'amber' },
  { code: 'PHY 101', icon: Atom, tone: 'indigo' },
  { code: 'PHY 107', icon: LockKeyhole, tone: 'slate', comingSoon: true },
];

const features = [
  {
    title: 'Learning Library',
    description: 'Past examination papers, lecture PDFs, and reference guides, verified and organized.',
    icon: BookOpen,
  },
  {
    title: 'My Notes',
    description: 'CS-focused note-taking for your course materials, all in one place.',
    icon: NotebookPen,
  },
  {
    title: 'Announcements & Progress',
    description: 'Important department updates and a clear view of what is happening in your courses.',
    icon: Bell,
  },
];

function CourseTile({ code, icon: Icon, tone, comingSoon }) {
  return (
    <article className={`course-tile course-tile-${tone}${comingSoon ? ' course-tile-coming' : ''}`}>
      <span className="course-icon">
        <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
      </span>
      <div className="course-tile-copy">
        <div className="course-tile-topline">
          <span className="course-code">{code}</span>
          {comingSoon && <span className="coming-label">Coming Soon</span>}
        </div>
        <p>{comingSoon ? 'Course materials are on the way' : 'Course materials and study resources'}</p>
        <span className={`course-status${comingSoon ? ' course-status-muted' : ''}`}>
          <span aria-hidden="true" />
          {comingSoon ? 'Not available yet' : 'Available to explore'}
        </span>
      </div>
    </article>
  );
}

function PublicNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { effectiveTheme, toggleTheme } = useTheme();

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Brand showDepartment />
        <nav aria-label="Main navigation" className={`public-nav${menuOpen ? ' public-nav-open' : ''}`}>
          <a href="#courses" onClick={closeMenu}>Courses</a>
          <a href="#library" onClick={closeMenu}>Library</a>
          <a href="#pricing" onClick={closeMenu}>Pricing</a>
          <Link className="nav-sign-in" onClick={closeMenu} to="/login">Sign In</Link>
          <Link className="button button-primary nav-create-account" onClick={closeMenu} to="/register">
            Create Account
          </Link>
        </nav>
        <div className="public-header-actions">
          <button
            aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={effectiveTheme === 'dark'}
            className="public-theme-toggle"
            onClick={toggleTheme}
            type="button"
          >
            {effectiveTheme === 'dark'
              ? <Sun aria-hidden="true" size={16} />
              : <Moon aria-hidden="true" size={16} />}
            <span>{effectiveTheme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="mobile-menu-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}

export default function LandingPage() {
  return (
    <div className="public-page">
      <PublicNav />
      <main>
        <section aria-labelledby="landing-title" className="landing-hero">
          <div className="hero-copy">
            <p className="hero-context">A clearer place to study</p>
            <h1 id="landing-title">The Academic Companion for Computer Science Students</h1>
            <p className="hero-description">
              Course materials, past exam questions, lecture notes, and study resources in one
              place, built for your CS journey.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" to="/register">Get Started</Link>
              <Link className="button button-quiet" to="/login">Sign In</Link>
            </div>
            <p className="launch-note">
              Official v1 launch <span>Standard ₦3,000</span> <span>Founder ₦5,000</span>
            </p>
            <div aria-label="Available courses" className="course-chips">
              {courses.filter((course) => !course.comingSoon).map((course) => (
                <span key={course.code}>{course.code}</span>
              ))}
            </div>
          </div>

          <div className="course-preview" id="courses">
            <div className="course-preview-heading">
              <span className="course-preview-mark"><Code2 aria-hidden="true" size={16} /></span>
              <div>
                <h2>Start with your courses</h2>
                <p>Materials gathered around your curriculum</p>
              </div>
            </div>
            <div className="course-grid">
              {courses.map((course) => <CourseTile key={course.code} {...course} />)}
            </div>
          </div>
        </section>

        <section aria-label="Study tools" className="feature-grid" id="library">
          {features.map(({ title, description, icon: Icon }) => (
            <article className="feature-card" key={title}>
              <span className="feature-icon">
                <Icon aria-hidden="true" size={20} strokeWidth={1.7} />
              </span>
              <h2>{title}</h2>
              <p>{description}</p>
            </article>
          ))}
        </section>

        <section aria-labelledby="pricing-title" className="pricing-section" id="pricing">
          <div className="section-heading">
            <div>
              <p className="section-context">Choose your access</p>
              <h2 id="pricing-title">Study with the support you need</h2>
            </div>
            <p>Simple passes. No recurring fees.</p>
          </div>
          <div className="pricing-grid">
            <article className="pricing-card">
              <div className="pricing-card-heading">
                <div>
                  <h3>Standard Pass</h3>
                  <p>For the semester ahead</p>
                </div>
                <span className="pricing-icon"><BookOpen aria-hidden="true" size={19} /></span>
              </div>
              <p className="pricing-amount">₦3,000 <span>one-time</span></p>
              <p className="pricing-description">
                Access the core CS courses, learning library, and your own study notes for six months.
              </p>
              <Link className="button button-outline" to="/register">Get Standard Pass</Link>
            </article>
            <article className="pricing-card pricing-card-founder">
              <div className="pricing-card-heading">
                <div>
                  <h3>Founder Pass</h3>
                  <p>For students building for the long term</p>
                </div>
                <span className="pricing-icon"><Sigma aria-hidden="true" size={19} /></span>
              </div>
              <p className="pricing-amount">₦5,000 <span>one-time</span></p>
              <p className="pricing-description">
                Lifetime access with no renewal fees, priority updates, and a dedicated Founder badge.
              </p>
              <Link className="button button-primary" to="/register">Get Founder Pass</Link>
            </article>
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <Brand />
        <p>Built for learning, one course at a time.</p>
      </footer>
    </div>
  );
}
