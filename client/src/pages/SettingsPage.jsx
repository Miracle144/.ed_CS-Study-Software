import { Monitor, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DashboardPageHeading } from '../components/DashboardUi';
import { useTheme } from '../context/ThemeContext';

const appearanceOptions = [
  {
    value: 'dark',
    title: 'Dark Mode',
    description: 'Pure black #000000',
    icon: Moon,
  },
  {
    value: 'light',
    title: 'Light Mode',
    description: 'Clean Apple Light',
    icon: Sun,
  },
  {
    value: 'system',
    title: 'System',
    description: 'Auto-sync with OS',
    icon: Monitor,
  },
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

  return (
    <section className="study-page settings-page">
      <DashboardPageHeading
        description="Choose how .ed looks on this device."
        eyebrow="Account & preferences"
        title="Settings"
      />

      <section aria-labelledby="appearance-heading" className="settings-section">
        <div className="settings-section-heading">
          <h2 id="appearance-heading">Appearance</h2>
          <p>Your choice is saved on this device.</p>
        </div>
        <fieldset aria-label="Appearance" className="appearance-options" role="radiogroup">
          {appearanceOptions.map(({ value, title, description, icon: Icon }) => (
            <label
              className={`appearance-option${theme === value ? ' appearance-option-selected' : ''}`}
              key={value}
            >
              <input
                checked={theme === value}
                name="appearance"
                onChange={() => setTheme(value)}
                type="radio"
                value={value}
              />
              <Icon aria-hidden="true" size={19} />
              <span className="appearance-option-title">{title}</span>
              <span className="appearance-option-description">{description}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section aria-labelledby="updates-heading" className="settings-section settings-updates-link">
        <div className="settings-section-heading">
          <h2 id="updates-heading">Announcements & updates</h2>
          <p>Keep up with department announcements and course news.</p>
        </div>
        <Link className="button button-outline" to="/dashboard/updates">
          Platform updates
        </Link>
      </section>
    </section>
  );
}
