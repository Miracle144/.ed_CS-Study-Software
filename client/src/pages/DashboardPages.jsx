export default function DashboardHome() {
  return (
    <section aria-labelledby="dashboard-title" className="dashboard-welcome">
      <div className="dashboard-welcome-icon">
        <span aria-hidden="true">.ed</span>
      </div>
      <p className="section-context">Your learning space</p>
      <h1 id="dashboard-title">Your study space</h1>
      <p>
        Your courses, notes, library, and department updates will be ready here.
      </p>
    </section>
  );
}

export function DashboardSectionPage({ title }) {
  return (
    <section aria-labelledby="dashboard-section-title" className="dashboard-placeholder">
      <p className="section-context">Your learning space</p>
      <h1 id="dashboard-section-title">{title}</h1>
      <p>This section is ready for your study materials.</p>
    </section>
  );
}

export function AdminPanelPage() {
  return (
    <section aria-labelledby="admin-title" className="dashboard-placeholder">
      <p className="section-context">Admin tools</p>
      <h1 id="admin-title">Admin Panel</h1>
      <p>Administration tools will appear here.</p>
    </section>
  );
}
