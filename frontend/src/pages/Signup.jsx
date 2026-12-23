import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';

function SignupForm({ role, cardTitle, submitLabel, loginText, loginLink, loginLabel, onSuccess }) {
  const { signup } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signup({ fullName, email, password, role });
      onSuccess(role === 'admin' ? '/admin' : '/portal');
    } catch (requestError) {
      setError(requestError.message || 'Signup failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card title={cardTitle}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="block text-sm font-semibold text-slate-700">Full name</label>
          <input className="input-field mt-1" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </div>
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
          {loading ? 'Creating account...' : submitLabel}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-500">
        {loginText} <Link to={loginLink} className="font-semibold text-brand-600">{loginLabel}</Link>
      </p>
    </Card>
  );
}

export default function Signup({ role = 'passenger' }) {
  const navigate = useNavigate();
  const isAdmin = role === 'admin';

  if (isAdmin) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-teal-50 px-4 py-10">
        <div className="mx-auto w-full max-w-5xl">
          <PageHeader title="Sign up" description="Create an admin account or a passenger account." />
          <div className="grid gap-6 md:grid-cols-2">
            <SignupForm
              role="admin"
              cardTitle="Create admin account"
              submitLabel="Create admin account"
              loginText="Already have an admin account?"
              loginLink="/admin/login"
              loginLabel="Admin login"
              onSuccess={navigate}
            />
            <SignupForm
              role="passenger"
              cardTitle="Create passenger account"
              submitLabel="Create passenger account"
              loginText="Already have an account?"
              loginLink="/portal/login"
              loginLabel="Passenger login"
              onSuccess={navigate}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50 to-teal-50 px-4">
      <div className="w-full max-w-md">
        <PageHeader title="Passenger sign up" description="Create a passenger account for the Passenger Portal." />
        <SignupForm
          role="passenger"
          cardTitle="Create passenger account"
          submitLabel="Create passenger account"
          loginText="Already have an account?"
          loginLink="/portal/login"
          loginLabel="Passenger login"
          onSuccess={navigate}
        />
      </div>
    </div>
  );
}
