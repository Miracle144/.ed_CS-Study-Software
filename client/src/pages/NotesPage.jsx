import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Code2,
  Italic,
  Link2,
  List,
  Share2,
  Sparkles,
  Trash2,
  Underline,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useNotification } from '../context/NotificationContext';
import useApiData from '../lib/useApiData';
import {
  DashboardPageHeading,
  EmptyState,
  ErrorState,
  InlineMessage,
  LoadingState,
} from '../components/DashboardUi';

const emptyCourses = [];
const emptyResources = [];
const emptyNote = { title: '', content: '', course_id: '', resource_id: '' };

function notesPath(filters) {
  const search = new URLSearchParams();
  if (filters.q) search.set('q', filters.q);
  if (filters.course_id) search.set('course_id', filters.course_id);
  const query = search.toString();
  return query ? `/api/notes?${query}` : '/api/notes';
}

function noteFormValues(note) {
  return {
    title: note.title,
    content: note.content,
    course_id: note.course_id || '',
    resource_id: note.resource_id || '',
  };
}

function formatUpdatedAt(value) {
  if (!value) return 'Recently updated';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

const markdownActions = [
  { label: 'Bold', before: '**', after: '**', Icon: Bold },
  { label: 'Italic', before: '*', after: '*', Icon: Italic },
  { label: 'Underline', before: '<u>', after: '</u>', Icon: Underline },
  { label: 'List', before: '- ', after: '', Icon: List },
  { label: 'Code', before: '`', after: '`', Icon: Code2 },
  { label: 'Link', before: '[', after: '](url)', Icon: Link2 },
];

export default function NotesPage() {
  const notify = useNotification();
  const coursesState = useApiData('/api/courses');
  const resourcesState = useApiData('/api/resources');
  const [filters, setFilters] = useState({ q: '', course_id: '' });
  const [appliedFilters, setAppliedFilters] = useState({ q: '', course_id: '' });
  const queryPath = useMemo(() => notesPath(appliedFilters), [appliedFilters]);
  const notesState = useApiData(queryPath);
  const [form, setForm] = useState(emptyNote);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [editorOpenOnMobile, setEditorOpenOnMobile] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1024);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [summary, setSummary] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [remainingToday, setRemainingToday] = useState(null);
  const contentRef = useRef(null);
  const notes = notesState.data?.notes || [];
  const courses = coursesState.data?.courses || emptyCourses;
  const resources = resourcesState.data?.resources || emptyResources;
  const courseCodeById = useMemo(
    () => new Map(courses.map((course) => [course.id, course.code])),
    [courses],
  );
  const resourceById = useMemo(
    () => new Map(resources.map((resource) => [resource.id, resource])),
    [resources],
  );
  const selectedCourseResources = form.course_id
    ? resources.filter((resource) => resource.course_id === form.course_id)
    : resources;

  useEffect(() => {
    function updateViewport() {
      setIsMobile(window.innerWidth < 1024);
    }

    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  function confirmDiscard() {
    return !hasUnsavedChanges
      || window.confirm('Discard your unsaved note changes?');
  }

  function startNewNote() {
    if (!confirmDiscard()) return;
    setSelectedNoteId(null);
    setForm(emptyNote);
    setHasUnsavedChanges(false);
    setEditorOpenOnMobile(true);
    setActionError('');
    setNotice('');
    setSummary('');
  }

  function selectNote(note) {
    if (!confirmDiscard()) return;
    setSelectedNoteId(note.id);
    setForm(noteFormValues(note));
    setHasUnsavedChanges(false);
    setEditorOpenOnMobile(true);
    setActionError('');
    setNotice('');
    setSummary('');
  }

  function returnToNoteList() {
    if (!confirmDiscard()) return;
    setEditorOpenOnMobile(false);
    setActionError('');
  }

  function updateForm(event) {
    const { name, value } = event.target;
    setForm((current) => {
      const next = { ...current, [name]: value };
      if (name === 'course_id'
          && next.resource_id
          && !resources.some((resource) => (
            resource.id === next.resource_id && resource.course_id === value
          ))) {
        next.resource_id = '';
      }
      return next;
    });
    setHasUnsavedChanges(true);
    setNotice('');
  }

  function applyMarkdown(before, after) {
    const textarea = contentRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = form.content.slice(start, end);
    let replacement = `${before}${selected || (before === '[' ? 'text' : '')}${after}`;
    if (before === '- ' && selected) {
      replacement = selected.split('\n').map((line) => `- ${line}`).join('\n');
    }
    const nextContent = `${form.content.slice(0, start)}${replacement}${form.content.slice(end)}`;
    setForm((current) => ({ ...current, content: nextContent }));
    setHasUnsavedChanges(true);
    setNotice('');

    const selectionStart = before === '[' && !selected
      ? start + 1
      : start + before.length;
    const selectionEnd = selected
      ? selectionStart + selected.length
      : before === '['
        ? selectionStart + 4
        : selectionStart;
    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(selectionStart, selectionEnd);
    }, 0);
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
      resource_id: form.resource_id || null,
    };

    try {
      const response = await apiRequest(
        selectedNoteId ? `/api/notes/${selectedNoteId}` : '/api/notes',
        {
          method: selectedNoteId ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        },
      );
      const note = response.note;

      notesState.setData((current) => {
        const existing = current?.notes || [];
        return {
          notes: selectedNoteId
            ? existing.map((entry) => (entry.id === note.id ? note : entry))
            : [note, ...existing],
        };
      });
      setSelectedNoteId(note.id);
      setForm(noteFormValues(note));
      setHasUnsavedChanges(false);
      notify({
        title: 'Note saved',
        description: note.title,
      });
      setEditorOpenOnMobile(true);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteNote(note) {
    if (!window.confirm(`Delete “${note.title}”? This cannot be undone.`)) return;

    setDeletingId(note.id);
    setActionError('');
    setNotice('');

    try {
      await apiRequest(`/api/notes/${note.id}`, { method: 'DELETE' });
      notesState.setData((current) => ({
        notes: (current?.notes || []).filter((entry) => entry.id !== note.id),
      }));
      if (selectedNoteId === note.id) {
        setSelectedNoteId(null);
        setForm(emptyNote);
        setHasUnsavedChanges(false);
        setEditorOpenOnMobile(false);
      }
      setNotice('Note deleted.');
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setDeletingId(null);
    }
  }

  async function shareNote() {
    setActionError('');
    setNotice('');
    const shareText = `${form.title.trim() || 'Study note'}\n\n${form.content}`;

    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: form.title || 'Study note', text: form.content });
        setNotice('Note shared.');
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        setNotice('Note copied to clipboard.');
      } else {
        throw new Error('Sharing is not available in this browser.');
      }
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setActionError(shareError.message);
    }
  }

  async function summarizeNote() {
    if (!form.content.trim() || summaryLoading) return;

    setSummaryLoading(true);
    setActionError('');
    setNotice('');
    setSummary('');

    try {
      const response = await apiRequest('/api/tutor/summarize-note', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim() || 'Study note',
          content: form.content,
        }),
      });
      setSummary(response.summary);
      setRemainingToday(response.remainingToday);
    } catch (requestError) {
      setActionError(requestError.message);
      if (requestError.status === 429) setRemainingToday(0);
    } finally {
      setSummaryLoading(false);
    }
  }

  function insertSummary() {
    setForm((current) => ({ ...current, content: summary }));
    setHasUnsavedChanges(true);
    setSummary('');
    setNotice('');
  }

  const selectedNote = notes.find((note) => note.id === selectedNoteId);
  const editorHiddenOnMobile = isMobile && !editorOpenOnMobile;
  const listHiddenOnMobile = isMobile && editorOpenOnMobile;

  return (
    <section className="study-page notes-page">
      <DashboardPageHeading
        description="A quiet place for ideas, course notes, and revision."
        eyebrow="Your study space"
        title="Notes"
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
      {resourcesState.error && (
        <InlineMessage variant="error">
          Resource links could not be loaded. <button className="text-button" onClick={resourcesState.retry} type="button">Retry</button>
        </InlineMessage>
      )}

      <div className="notes-workspace">
        <aside
          className={listHiddenOnMobile ? 'notes-list-pane notes-pane-hidden-mobile' : 'notes-list-pane'}
          hidden={listHiddenOnMobile}
        >
          <div className="notes-list-heading">
            <div>
              <p className="section-context">Your notebook</p>
              <h2>All notes <span>{notes.length}</span></h2>
            </div>
            <button
              aria-label="New Note"
              className="button button-primary notes-new-note"
              onClick={startNewNote}
              type="button"
            >
              + New Note
            </button>
          </div>

          <form
            className="notes-list-filters"
            onSubmit={(event) => {
              event.preventDefault();
              if (!confirmDiscard()) return;
              setAppliedFilters({ ...filters });
              setSelectedNoteId(null);
              setForm(emptyNote);
              setHasUnsavedChanges(false);
              setEditorOpenOnMobile(false);
            }}
          >
            <label className="notes-search">
              <span className="visually-hidden">Search notes</span>
              <input
                name="q"
                onChange={updateFilter}
                placeholder="Search notes"
                type="search"
                value={filters.q}
              />
            </label>
            <label className="notes-course-filter">
              <span className="visually-hidden">Course filter</span>
              <select name="course_id" onChange={updateFilter} value={filters.course_id}>
                <option value="">All courses</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.code}</option>
                ))}
              </select>
            </label>
            <button className="button button-outline notes-filter-submit" type="submit">
              Search
            </button>
          </form>

          {notesState.loading ? (
            <LoadingState label="Loading notes" />
          ) : notesState.error ? (
            <ErrorState error={notesState.error} onRetry={notesState.retry} />
          ) : notes.length === 0 ? (
            <EmptyState
              description="Create your first note or adjust your search."
              title="No notes yet"
            />
          ) : (
            <div aria-label="Note list" className="notes-list-items">
              {notes.map((note) => {
                const courseCode = note.course_code || courseCodeById.get(note.course_id);
                const resourceTitle = note.resource_title
                  || resourceById.get(note.resource_id)?.title;
                return (
                  <article
                    className={selectedNoteId === note.id ? 'note-list-card note-list-card-active' : 'note-list-card'}
                    key={note.id}
                  >
                    <button
                      aria-label={`Select note: ${note.title}`}
                      aria-pressed={selectedNoteId === note.id}
                      className="note-list-select"
                      onClick={() => selectNote(note)}
                      type="button"
                    >
                      <span className="note-list-title">{note.title}</span>
                      <span className="note-list-meta">
                        {courseCode && <span className="note-course-badge">{courseCode}</span>}
                        {resourceTitle && <span className="note-resource-name">{resourceTitle}</span>}
                      </span>
                      <span className="note-list-preview">{note.content}</span>
                      <time dateTime={note.updated_at || note.created_at}>
                        {formatUpdatedAt(note.updated_at || note.created_at)}
                      </time>
                    </button>
                    <button
                      aria-label={`Delete ${note.title}`}
                      className="note-list-delete"
                      disabled={deletingId === note.id}
                      onClick={() => deleteNote(note)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={15} />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </aside>

        <section
          aria-label="Note editor"
          className={editorHiddenOnMobile ? 'note-editor-pane notes-pane-hidden-mobile' : 'note-editor-pane'}
          hidden={editorHiddenOnMobile}
        >
          {isMobile && editorOpenOnMobile && (
            <button className="notes-back-button" onClick={returnToNoteList} type="button">
              <ArrowLeft aria-hidden="true" size={17} />
              <span>Back to Notes</span>
            </button>
          )}
          <div className="note-editor-meta">
            <div className="note-linked-context">
              {form.course_id && (
                <span className="note-course-badge">
                  {courseCodeById.get(form.course_id) || 'Course'}
                </span>
              )}
              {form.resource_id && resourceById.get(form.resource_id) && (
                <span>{resourceById.get(form.resource_id).title}</span>
              )}
            </div>
            <span aria-live="polite" className="note-save-status">
              {hasUnsavedChanges ? 'Unsaved changes' : selectedNote ? 'Saved' : 'New note'}
            </span>
          </div>

          <form className="note-editor-form" onSubmit={saveNote}>
            <label className="note-title-field">
              <span className="visually-hidden">Note title</span>
              <input
                maxLength={200}
                name="title"
                onChange={updateForm}
                placeholder="Untitled note"
                required
                value={form.title}
              />
            </label>

            <label className="note-content-field">
              <span className="visually-hidden">Note content</span>
              <textarea
                maxLength={20000}
                name="content"
                onChange={updateForm}
                placeholder="Start writing…"
                ref={contentRef}
                required
                value={form.content}
              />
            </label>

            <div className="note-editor-fields">
              <label className="note-select-field">
                <span>Course</span>
                <select name="course_id" onChange={updateForm} value={form.course_id}>
                  <option value="">No course linked</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>{course.code}</option>
                  ))}
                </select>
              </label>
              <label className="note-select-field">
                <span>Linked resource</span>
                <select
                  name="resource_id"
                  onChange={updateForm}
                  value={form.resource_id}
                >
                  <option value="">No resource linked</option>
                  {selectedCourseResources.map((resource) => (
                    <option key={resource.id} value={resource.id}>{resource.title}</option>
                  ))}
                </select>
              </label>
            </div>

            <div aria-label="Note formatting" className="note-formatting-toolbar" role="toolbar">
              {markdownActions.map(({ label, before, after, Icon }) => (
                <button
                  aria-label={label}
                  className="note-format-button"
                  key={label}
                  onClick={() => applyMarkdown(before, after)}
                  type="button"
                >
                  <Icon aria-hidden="true" size={16} />
                  <span>{label}</span>
                </button>
              ))}
              <button
                className="note-format-button note-ai-assist"
                disabled={!form.content.trim() || summaryLoading}
                onClick={() => void summarizeNote()}
                type="button"
              >
                <Sparkles aria-hidden="true" size={16} />
                <span>AI Assist</span>
              </button>
            </div>

            <div className="note-editor-actions">
              <button className="button button-primary" disabled={saving} type="submit">
                {saving ? 'Saving…' : selectedNoteId ? 'Save changes' : 'Save note'}
              </button>
              <button className="button button-quiet" onClick={() => void shareNote()} type="button">
                <Share2 aria-hidden="true" size={15} />
                Share
              </button>
              <button
                className="button button-quiet"
                disabled={!form.content.trim() || summaryLoading}
                onClick={() => void summarizeNote()}
                type="button"
              >
                <Sparkles aria-hidden="true" size={15} />
                {summaryLoading ? 'Summarizing…' : 'AI summarize'}
              </button>
            </div>
          </form>

          {summary && (
            <section aria-label="AI note summary" className="note-summary-panel">
              <div>
                <h2>Summary</h2>
                <p>{summary}</p>
                {remainingToday !== null && (
                  <span className="note-summary-quota">Messages left today: {remainingToday}</span>
                )}
              </div>
              <button className="button button-outline" onClick={insertSummary} type="button">
                Insert summary
              </button>
            </section>
          )}
        </section>
      </div>
    </section>
  );
}
