// Loads and updates passenger complaints through the Flask API.
// If the backend is not running, the hook falls back to sample complaints so
// the pages still show useful content during the demo.

import { useCallback, useEffect, useState } from 'react';
import { sampleComplaints } from '../data/sampleData';
import { apiRequest } from '../lib/api';

export default function useComplaints() {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/complaints');
      setComplaints(data.complaints || []);
      setError(null);
    } catch {
      setComplaints((previous) => (previous.length ? previous : sampleComplaints));
      setError('Cannot reach the backend. Showing sample complaints instead.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const updateStatus = useCallback(
    async (id, status) => {
      try {
        const data = await apiRequest(`/complaints/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        setComplaints((previous) =>
          previous.map((item) => (item.id === id ? data.complaint : item)),
        );
        setError(null);
        return data.complaint;
      } catch {
        setComplaints((previous) =>
          previous.map((item) => (item.id === id ? { ...item, status } : item)),
        );
        setError('Backend unavailable. The status changed on this page only.');
        return null;
      }
    },
    [],
  );

  const addComplaint = useCallback(async (payload) => {
    const data = await apiRequest('/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setComplaints((previous) => [data.complaint, ...previous]);
    setError(null);
    return data;
  }, []);

  return { complaints, loading, error, reload, updateStatus, addComplaint };
}
