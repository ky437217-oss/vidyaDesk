import { useState, useMemo } from 'react';
import {
  Search,
  Wand2,
  Plus,
  Trash2,
  Loader2,
  RotateCw,
  BrainCircuit,
  Pencil,
} from 'lucide-react';
import type { Flashcard, SmartNote, StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS, SUBJECT_OPTIONS } from '../types/study';
import { organizeSmartNotes } from '../lib/studyApi';
import { MarkdownView } from './MarkdownView';

interface SmartNotesViewProps {
  notes: SmartNote[];
  defaultLanguage: StudyLanguage;
  onCreateNote: (input: {
    title: string;
    subject: string;
    chapter?: string;
    summary?: string;
    content: string;
    tags?: string[];
    flashcards?: Flashcard[];
    source: SmartNote['source'];
  }) => Promise<string>;
  onUpdateNote: (
    noteId: string,
    input: {
      title: string;
      subject: string;
      chapter: string;
      summary: string;
      content: string;
      tags: string[];
      flashcards: Flashcard[];
      source: SmartNote['source'];
    }
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onStartQuizFromNote: (topic: string, sourceText: string) => void;
  onLogStudy: (subject: string, minutes: number, activityType: 'notes') => Promise<void>;
}

export function SmartNotesView({
  notes,
  defaultLanguage,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onStartQuizFromNote,
  onLogStudy,
}: SmartNotesViewProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [mode, setMode] = useState<'view' | 'organize' | 'manual' | 'edit'>('view');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);

  // Organize raw notes state
  const [rawText, setRawText] = useState('');
  const [subjectHint, setSubjectHint] = useState('Auto-detect');
  const [organizing, setOrganizing] = useState(false);
  const [error, setError] = useState('');

  // Manual / edit note state
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('General');
  const [editChapter, setEditChapter] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editTags, setEditTags] = useState('');
  const [saving, setSaving] = useState(false);

  // Flashcards interactive flip state
  const [flippedIndices, setFlippedIndices] = useState<Record<number, boolean>>({});

  const subjects = useMemo(() => {
    const s = new Set<string>(['All']);
    for (const n of notes) s.add(n.subject);
    return Array.from(s);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (subjectFilter !== 'All' && n.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.chapter.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, search, subjectFilter]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? filteredNotes[0] ?? null,
    [notes, selectedId, filteredNotes]
  );

  const handleOrganize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rawText.trim().length < 10) {
      setError('Paste or write a few sentences of rough notes first.');
      return;
    }
    setError('');
    setOrganizing(true);
    try {
      const organized = await organizeSmartNotes({
        rawText: rawText.trim(),
        subjectHint: subjectHint === 'Auto-detect' ? '' : subjectHint,
        language,
      });
      const newId = await onCreateNote({
        ...organized,
        source: 'organized',
      });
      await onLogStudy(organized.subject, 10, 'notes');
      setSelectedId(newId);
      setRawText('');
      setFlippedIndices({});
      setMode('view');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not organize these notes.');
    } finally {
      setOrganizing(false);
    }
  };

  const openEditMode = (note: SmartNote) => {
    setEditTitle(note.title);
    setEditSubject(note.subject);
    setEditChapter(note.chapter);
    setEditSummary(note.summary);
    setEditContent(note.content);
    setEditTags(note.tags.join(', '));
    setMode('edit');
  };

  const openManualMode = () => {
    setEditTitle('');
    setEditSubject('General');
    setEditChapter('');
    setEditSummary('');
    setEditContent('');
    setEditTags('');
    setMode('manual');
  };

  const handleSaveManualOrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    setSaving(true);
    setError('');
    const parsedTags = editTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);
    try {
      if (mode === 'edit' && selectedNote) {
        await onUpdateNote(selectedNote.id, {
          title: editTitle.trim(),
          subject: editSubject,
          chapter: editChapter.trim(),
          summary: editSummary.trim(),
          content: editContent,
          tags: parsedTags,
          flashcards: selectedNote.flashcards,
          source: selectedNote.source,
        });
      } else {
        const id = await onCreateNote({
          title: editTitle.trim(),
          subject: editSubject,
          chapter: editChapter.trim(),
          summary: editSummary.trim(),
          content: editContent,
          tags: parsedTags,
          flashcards: [],
          source: 'manual',
        });
        setSelectedId(id);
      }
      setMode('view');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Smart Notes</h1>
          <p className="mt-1 text-sm text-slate-600">
            Turn rough lecture text into clean outlines, subject tags, and study flashcards.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={openManualMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Note
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setMode('organize');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            Auto-Organize
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-[#e4e7ec] space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes or tags..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#d0d5dd] rounded-lg"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {subjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSubjectFilter(sub)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    subjectFilter === sub
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#f1f5f9] max-h-[560px] overflow-y-auto">
            {filteredNotes.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">No matching notes yet.</p>
            ) : (
              filteredNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(note.id);
                    setFlippedIndices({});
                    setMode('view');
                  }}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selectedNote?.id === note.id && mode === 'view'
                      ? 'bg-blue-50/70'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{note.title}</p>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    {note.subject}
                    {note.chapter ? ` · ${note.chapter}` : ''}
                    {note.flashcards.length > 0 ? ` · ${note.flashcards.length} cards` : ''}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Detail / Organizer */}
        <div className="lg:col-span-8 bg-white border border-[#e4e7ec] rounded-xl p-6 min-h-[520px]">
          {mode === 'organize' && (
            <form onSubmit={handleOrganize} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e4e7ec]">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Auto-Organize Raw Notes</h2>
                  <p className="text-xs text-slate-500">
                    Paste lecture scribbles, voice transcripts, or textbook text to generate headings, summary, tags, and flashcards.
                  </p>
                </div>
                <div className="flex items-center p-1 bg-slate-100 rounded-lg">
                  {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLanguage(lang)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {LANGUAGE_LABELS[lang]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Subject Hint</label>
                <select
                  value={subjectHint}
                  onChange={(e) => setSubjectHint(e.target.value)}
                  className="px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
                >
                  <option value="Auto-detect">Auto-detect</option>
                  {SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Raw Notes</label>
                <textarea
                  rows={10}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste messy class notes or bullet fragments here..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#d0d5dd] rounded-lg resize-none"
                />
              </div>

              {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={organizing}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {organizing && <Loader2 className="w-4 h-4 animate-spin" />}
                  {organizing ? 'Organizing...' : 'Organize & Save'}
                </button>
              </div>
            </form>
          )}

          {(mode === 'manual' || mode === 'edit') && (
            <form onSubmit={handleSaveManualOrEdit} className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 pb-3 border-b border-[#e4e7ec]">
                {mode === 'edit' ? 'Edit Note' : 'Create Note'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                  <input
                    required
                    maxLength={160}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                  <select
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
                  >
                    {SUBJECT_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Chapter</label>
                  <input
                    maxLength={100}
                    value={editChapter}
                    onChange={(e) => setEditChapter(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tags (comma-separated)</label>
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="formulas, revision, board-exam"
                    className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Short Summary</label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Content (Markdown supported)</label>
                <textarea
                  rows={9}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#d0d5dd] rounded-lg resize-none"
                />
              </div>
              {error && <p className="text-xs text-red-700">{error}</p>}
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>
          )}

          {mode === 'view' && !selectedNote && (
            <div className="flex flex-col items-center justify-center text-center py-10">
              <img
                src="/src/assets/images/vidyadesk_empty_notes_1798109939272.jpg"
                alt="Stacked study index cards and blue linen notebook on stone desk"
                referrerPolicy="no-referrer"
                className="w-60 h-44 object-cover rounded-xl border border-[#e4e7ec] mb-6"
              />
              <h2 className="text-lg font-semibold text-slate-900">Your Smart Notes library is empty</h2>
              <p className="mt-1.5 text-sm text-slate-500 max-w-sm">
                Paste rough lecture notes for automatic structuring with flashcards, or save answers directly from AI Chat, PDF Reader, and Homework Solver.
              </p>
              <button
                type="button"
                onClick={() => setMode('organize')}
                className="mt-5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Organize First Note
              </button>
            </div>
          )}

          {mode === 'view' && selectedNote && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#e4e7ec]">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {selectedNote.subject}
                    {selectedNote.chapter ? ` · ${selectedNote.chapter}` : ''}
                    {selectedNote.tags.length > 0 ? ` · ${selectedNote.tags.join(', ')}` : ''}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">{selectedNote.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStartQuizFromNote(selectedNote.title, selectedNote.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <BrainCircuit className="w-3.5 h-3.5" />
                    Practice Quiz
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditMode(selectedNote)}
                    className="p-1.5 text-slate-600 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
                    title="Edit note"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteNote(selectedNote.id)}
                    className="p-1.5 text-slate-500 hover:text-red-600 border border-[#d0d5dd] rounded-lg hover:bg-red-50 cursor-pointer"
                    title="Delete note"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedNote.summary && (
                <div className="bg-[#f6f7f9] rounded-lg p-4">
                  <p className="text-xs font-semibold text-slate-600 mb-1">Summary</p>
                  <p className="text-sm text-slate-800 leading-relaxed">{selectedNote.summary}</p>
                </div>
              )}

              <MarkdownView content={selectedNote.content} />

              {selectedNote.flashcards.length > 0 && (
                <div className="pt-5 border-t border-[#e4e7ec]">
                  <p className="text-sm font-semibold text-slate-900 mb-3">
                    Flashcards ({selectedNote.flashcards.length}) · Click to flip
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedNote.flashcards.map((card, idx) => {
                      const flipped = Boolean(flippedIndices[idx]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setFlippedIndices((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className={`text-left p-4 rounded-xl border transition-colors min-h-[110px] flex flex-col justify-between cursor-pointer ${
                            flipped
                              ? 'bg-blue-50 border-blue-200'
                              : 'bg-white border-[#e4e7ec] hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-medium text-slate-500 mb-1.5">
                              {flipped ? 'Answer' : `Question ${idx + 1}`}
                            </p>
                            <p className="text-sm text-slate-900 leading-relaxed">
                              {flipped ? card.a : card.q}
                            </p>
                          </div>
                          <span className="mt-3 inline-flex items-center gap-1 text-xs text-blue-700 font-medium">
                            <RotateCw className="w-3 h-3" />
                            {flipped ? 'Show question' : 'Reveal answer'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
