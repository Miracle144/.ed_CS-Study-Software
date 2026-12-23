import { useMemo, useState } from 'react';
import { FilePlus2, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';

const emptyCourses = [];

function notesPath(filters) {
  const search = new URLSearchParams();
  if (filters.q) search.set('q', filters.q);
  if (filters.course_id) search.set('course_id', filters.course_id);
  const query = search.toString();
  return query ? `/api/notes?${query}` : '/api/notes';
}

const emptyNote = { title: '', content: '', course_id: '' };

export default function NotesPage() {
  const coursesState = useApiData('/api/courses');
  const [filters, setFilters] = useState({ q: '', course_id: '' });
  const [appliedFilters, setAppliedFilters] = useState({ q: '', course_id: '' });
  const queryPath = useMemo(() => notesPath(appliedFilters), [appliedFilters]);
  const notesState = useApiData(queryPath);
  const [form, setForm] = useState(emptyNote);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const notes = notesState.data?.notes || [];
  const courses = coursesState.data?.courses || emptyCourses;
  const courseCodeById = useMemo(
    () => new Map(courses.map((course) => [course.id, course.code])),
    [courses],
  );

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  function updateForm(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  function startEditing(note) {
    setEditingId(note.id);
    setForm({
      title: note.title,
      content: note.content,
      course_id: note.course_id || '',
    });
    setActionError('');
    setNotice('');
  }

  function cancelEditing() {
    setEditingId(null);
    setForm(emptyNote);
    setActionError('');
  }

  async function saveNote(event) {
    event.preventDefault();
    setSaving(true);
    setActionError('');
    setNotice('');
    const body = {
      title: form.title.trim(),
      content: form.content,
      course_id: form.course_id || null,
    };

    try {
      const response = await apiRequest(
        editingId ? `/api/notes/${editingId}` : '/api/notes',
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        },
      );
      const note = response.note;

      notesState.setData((current) => {
        const existing = current?.notes || [];
        return {
          notes: editingId
            ? existing.map((entry) => (entry.id === note.id ? note : entry))
            : [note, ...existing],
        };
      });
      setNotice(editingId ? 'Changes saved.' : 'Note saved.');
      setEditingId(null);
      setForm(emptyNote);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteNote(note) {
    if (!window.confirm(`Delete “${note.title}”? This cannot be undone.`)) {
      return;
    }

    setDeletingId(note.id);
    setActionError('');
    setNotice('');

    try {
      await apiRequest(`/api/notes/${note.id}`, { method: 'DELETE' });
      notesState.setData((current) => ({
        notes: (current?.notes || []).filter((entry) => entry.id !== note.id),
      }));
      if (editingId === note.id) cancelEditing();
      setNotice('Note deleted.');
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="study-page">
      <DashboardPageHeading
        description="Keep your course ideas and study notes together."
        eyebrow="Your study space"
        title="My Notes"
      >
        <span className="page-count">{notes.length} {notes.length === 1 ? 'note' : 'notes'}</span>
      </DashboardPageHeading>

      {actionError && <InlineMessage variant="error">{actionError}</InlineMessage>}
      {notice && <InlineMessage>{notice}</InlineMessage>}
      {coursesState.error && (
        <InlineMessage variant="error">
          Course options could not be loaded. <button className="text-button" onClick={coursesState.retry} type="button">Retry</button>
        </InlineMessage>
      )}

      <div className="notes-layout">
        <form className="study-card note-editor" onSubmit={saveNote}>
          <div className="note-editor-heading">
            <span className="section-icon" aria-hidden="true"><FilePlus2 size={18} /></span>
            <div>
              <h2>{editingId ? 'Edit note' : 'Create a note'}</h2>
              <p>{editingId ? 'Update your study note.' : 'Capture an idea while it is fresh.'}</p>
            </div>
          </div>
          <label className="form-field">
            <span>Note title</span>
            <input
              maxLength={200}
              name="title"
              onChange={updateForm}
              required
              value={form.title}
            />
          </label>
          <label className="form-field">
            <span>Note content</span>
            <textarea
              maxLength={20000}
              name="content"
              onChange={updateForm}
              required
              rows={5}
              value={form.content}
            />
          </label>
          <label className="form-field">
            <span>Course (optional)</span>
            <select name="course_id" onChange={updateForm} value={form.course_id}>
              <option value="">No course linked</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>{course.code}</option>
              ))}
            </select>
          </label>
          <div className="note-editor-actions">
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save note'}
            </button>
            {editingId && (
              <button className="button button-quiet" onClick={cancelEditing} type="button">
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="notes-list-section">
          <form
            className="filter-panel notes-filter-panel"
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedFilters({ ...filters });
            }}
          >
            <label className="form-field">
              <span>Search notes</span>
              <input name="q" onChange={updateFilter} value={filters.q} />
            </label>
            <label className="form-field">
              <span>Course filter</span>
              <select name="course_id" onChange={updateFilter} value={filters.course_id}>
                <option value="">All courses</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.code}</option>
                ))}
              </select>
            </label>
            <button className="button button-outline" type="submit">Search notes</button>
          </form>

          {notesState.loading ? (
            <LoadingState label="Loading notes" />
          ) : notesState.error ? (
            <ErrorState error={notesState.error} onRetry={notesState.retry} />
          ) : notes.length === 0 ? (
            <EmptyState
              description="Create your first note or adjust your search."
              title="No notes found"
            />
          ) : (
            <div className="study-card-list notes-list">
              {notes.map((note) => (
                <article className="study-card note-card" key={note.id}>
                  <div className="note-card-copy">
                    <div className="note-card-heading">
                      <h3>{note.title}</h3>
                      {(note.course_code || courseCodeById.get(note.course_id)) && (
                        <span className="status-badge">
                          {note.course_code || courseCodeById.get(note.course_id)}
                        </span>
                      )}
                    </div>
                    <p>{note.content}</p>
                  </div>
                  <div className="note-card-actions">
                    <button
                      aria-label={`Edit ${note.title}`}
                      className="icon-button"
                      onClick={() => startEditing(note)}
                      type="button"
                    >
                      <Pencil aria-hidden="true" size={16} />
                      <span>Edit</span>
                    </button>
                    <button
                      aria-label={`Delete ${note.title}`}
                      className="icon-button icon-button-danger"
                      disabled={deletingId === note.id}
                      onClick={() => deleteNote(note)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={16} />
                      <span>{deletingId === note.id ? 'Deleting…' : 'Delete'}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
