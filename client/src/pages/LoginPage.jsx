import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand';
import PasswordField from '../components/PasswordField';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await login({ identifier, password });
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section aria-labelledby="login-title" className="auth-card">
        <Brand />
        <div className="auth-heading">
          <h1 id="login-title">Welcome back</h1>
          <p>Sign in to pick up where you left off.</p>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="login-identifier">Email or Username</label>
            <input
              autoComplete="username"
              id="login-identifier"
              onChange={(event) => setIdentifier(event.target.value)}
              required
              value={identifier}
            />
          </div>
          <PasswordField
            id="login-password"
            onChange={(event) => setPassword(event.target.value)}
            value={password}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" disabled={submitting} type="submit">
            {submitting ? 'Signing in…' : 'Login'}
          </button>
        </form>
        <p className="auth-switch">
          New to .ed? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
