import { useEffect, useState } from 'react';

import { ContactTable } from '../components/contacts/ContactTable';
import { ContactEditor } from '../components/contacts/ContactEditor';

import { listPeople, deletePerson } from '../services/people';
import { pushToast } from '../lib/toast';
import { toErrorMessage } from '../lib/utils';

import type { Contact } from '../types/contact';

export function People() {
  const [people, setPeople] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Contact | null>(null);

  async function loadPeople() {
    try {
      setLoading(true);
      setError(null);
      const data = await listPeople();
      setPeople(data);
    } catch (err) {
      console.error('SUPABASE PEOPLE ERROR:', err);
      setError(toErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPeople();
  }, []);

  const openNew = () => {
    setEditTarget(null);
    setEditorOpen(true);
  };

  const openEdit = (id: string) => {
    const p = people.find((x) => x.id === id) ?? null;
    setEditTarget(p);
    setEditorOpen(true);
  };

  const doDelete = async (id: string) => {
    if (!confirm('Delete this person? This removes the row from Supabase.')) return;
    try {
      await deletePerson(id);
      pushToast('Removed');
      await loadPeople();
    } catch (err) {
      pushToast('Could not delete person: ' + toErrorMessage(err));
    }
  };

  return (
    <div>
      <div className="section-title">
        <h2>Employees &amp; vendors</h2>
        <button className="btn primary" onClick={openNew}>
          + Add person
        </button>
      </div>

      {error && (
        <div
          className="card"
          style={{
            marginBottom: 14,
            borderColor: 'var(--danger)',
            color: 'var(--danger)',
          }}
        >
          Error loading people: {error}
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div className="empty">Loading people…</div>
        ) : (
          <ContactTable
            people={people}
            onEdit={openEdit}
            onDelete={doDelete}
          />
        )}
      </div>

      <ContactEditor
        open={editorOpen}
        editing={editTarget}
        onClose={() => {
          setEditorOpen(false);
          loadPeople();
        }}
      />
    </div>
  );
}
