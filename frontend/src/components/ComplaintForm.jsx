// Complaint form used in the passenger portal.
// Submitting calls the onSubmit prop, which sends the complaint to the Flask API.

import { useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { routes, stopsById, routesById } from '../data/sampleData';
import Notice from './Notice';

const EMPTY_FORM = {
  passenger: '',
  route: '',
  stop: '',
  message: '',
};

export default function ComplaintForm({ onSubmit }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState(null);

  const stopsForRoute =
    form.route && routesById[form.route]
      ? routesById[form.route].stopIds.map((id) => stopsById[id]).filter(Boolean)
      : [];

  const updateField = (field) => (event) => {
    const { value } = event.target;
    setForm((previous) => ({
      ...previous,
      [field]: value,
      ...(field === 'route' ? { stop: '' } : {}),
    }));
    setSuccess(null);
    setError(null);
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setSuccess(null);
    setError(null);

    if (form.message.trim().length < 10) {
      setError('Please write at least 10 characters in the message.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSubmit({
        ...form,
        passenger: form.passenger.trim(),
        message: form.message.trim(),
      });
      const created = result.complaint;
      const classification = result.classification || {};
      const confidence =
        classification.confidence !== undefined
          ? ` (${Math.round(classification.confidence * 100)}% confidence)`
          : '';
      setSuccess(
        `Complaint submitted. Reference: #C-${String(created.id).padStart(3, '0')}. ` +
          `Predicted category: ${classification.category || created.category}${confidence}. ` +
          `Status: ${created.status}.`,
      );
      setForm(EMPTY_FORM);
    } catch (submitError) {
      setError(
        submitError.message ||
          'Could not submit the complaint. Check that the backend is running and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {success && (
        <Notice tone="success" icon={CheckCircle2}>
          {success}
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}

      <div>
        <label htmlFor="complaint-name" className="mb-1 block text-sm font-medium text-slate-700">
          Full name
        </label>
        <input
          id="complaint-name"
          type="text"
          required
          minLength={2}
          value={form.passenger}
          onChange={updateField('passenger')}
          placeholder="e.g. Ananya Sharma"
          className="input-field"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="complaint-route" className="mb-1 block text-sm font-medium text-slate-700">
            Route
          </label>
          <select
            id="complaint-route"
            required
            value={form.route}
            onChange={updateField('route')}
            className="input-field"
          >
            <option value="">Select a route</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.code} · {route.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="complaint-stop" className="mb-1 block text-sm font-medium text-slate-700">
            Nearest stop
          </label>
          <select
            id="complaint-stop"
            value={form.stop}
            onChange={updateField('stop')}
            disabled={!form.route}
            className="input-field disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="">{form.route ? 'Select a stop (optional)' : 'Select a route first'}</option>
            {stopsForRoute.map((stop) => (
              <option key={stop.id} value={stop.name}>
                {stop.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="complaint-message" className="mb-1 block text-sm font-medium text-slate-700">
          Message
        </label>
        <textarea
          id="complaint-message"
          required
          rows={4}
          maxLength={500}
          value={form.message}
          onChange={updateField('message')}
          placeholder="Tell us what happened, and when."
          className="input-field resize-none"
        />
        <p className="mt-1 text-right text-xs text-slate-400">{form.message.length}/500</p>
      </div>

      <button type="submit" disabled={submitting} className="btn-teal w-full">
        <Send className="h-4 w-4" />
        {submitting ? 'Submitting…' : 'Submit complaint'}
      </button>

      <p className="text-xs text-slate-400">
        Complaints are saved to the local SQLite database through the Flask API.
      </p>
    </form>
  );
}
