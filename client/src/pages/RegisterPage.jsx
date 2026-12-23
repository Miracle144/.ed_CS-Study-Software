import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand';
import PasswordField from '../components/PasswordField';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    username: '',
    password: '',
    confirm_password: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function updateField(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (form.password !== form.confirm_password) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      await register({
        full_name: form.full_name,
        email: form.email,
        username: form.username,
        password: form.password,
      });
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section aria-labelledby="register-title" className="auth-card auth-card-register">
        <Brand />
        <div className="auth-heading">
          <h1 id="register-title">Create your account</h1>
          <p>A focused space for your courses and study materials.</p>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="register-full-name">Full Name</label>
            <input
              autoComplete="name"
              id="register-full-name"
              onChange={updateField('full_name')}
              required
              value={form.full_name}
            />
          </div>
          <div className="form-field">
            <label htmlFor="register-email">Email Address</label>
            <input
              autoComplete="email"
              id="register-email"
              onChange={updateField('email')}
              required
              type="email"
              value={form.email}
            />
          </div>
          <div className="form-field">
            <label htmlFor="register-username">Username</label>
            <input
              autoComplete="username"
              id="register-username"
              onChange={updateField('username')}
              required
              value={form.username}
            />
          </div>
          <PasswordField
            autoComplete="new-password"
            id="register-password"
            minLength={8}
            onChange={updateField('password')}
            value={form.password}
          />
          <PasswordField
            autoComplete="new-password"
            id="register-confirm-password"
            label="Confirm Password"
            minLength={8}
            onChange={updateField('confirm_password')}
            value={form.confirm_password}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" disabled={submitting} type="submit">
            {submitting ? 'Creating account…' : 'Create Account'}
          </button>
        </form>
        <p className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
