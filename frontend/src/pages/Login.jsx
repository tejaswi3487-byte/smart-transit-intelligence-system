import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';

const COPY = {
  admin: {
    title: 'Admin login',
    description: 'Sign in to the Admin Dashboard. Only admin accounts can use this page.',
    cardTitle: 'Admin console login',
    submit: 'Sign in to Admin Dashboard',
    signupText: 'Need an admin account?',
    signupLink: '/admin/signup',
    signupLabel: 'Create an admin account',
  },
  passenger: {
    title: 'Passenger login',
    description: 'Sign in to the Passenger Portal with the account you created.',
    cardTitle: 'Passenger portal login',
    submit: 'Sign in to Passenger Portal',
    signupText: 'No account yet?',
    signupLink: '/portal/signup',
    signupLabel: 'Create a passenger account',
  },
};

export default function Login({ role = 'passenger' }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const copy = COPY[role] || COPY.passenger;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login({ email, password, role });
      navigate(role === 'admin' ? '/admin' : '/portal');
    } catch (requestError) {
      setError(requestError.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50 to-teal-50 px-4">
      <div className="w-full max-w-md">
        <PageHeader title={copy.title} description={copy.description} />
        <Card title={copy.cardTitle}>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Email</label>
              <input className="input-field mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700">Password</label>
              <input className="input-field mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? 'Signing in...' : copy.submit}
            </button>
          </form>
          <p className="mt-4 text-sm text-slate-500">
            {copy.signupText} <Link to={copy.signupLink} className="font-semibold text-brand-600">{copy.signupLabel}</Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
