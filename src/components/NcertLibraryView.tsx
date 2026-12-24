import { useState, useMemo, useRef } from 'react';
import {
  BookOpen,
  Search,
  ChevronRight,
  ArrowLeft,
  Volume2,
  BookmarkPlus,
  BrainCircuit,
  Loader2,
  Send,
  Download,
  RotateCw,
} from 'lucide-react';
import {
  NCERT_CLASSES,
  NCERT_TOTAL_BOOKS,
  NCERT_TOTAL_CHAPTERS,
} from '../data/ncertCatalog';
import type { NcertBook, NcertClassLevel } from '../data/ncertCatalog';
import type { Flashcard, StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS } from '../types/study';
import {
  explainNcertChapter,
  generateFullChapterNotes,
  synthesizeSpeech,
} from '../lib/studyApi';
import type { FullChapterNotes, NcertExplainMode } from '../lib/studyApi';
import { MarkdownView } from './MarkdownView';

interface NcertLibraryViewProps {
  defaultLanguage: StudyLanguage;
  onSaveFullNote: (input: {
    title: string;
    subject: string;
    chapter?: string;
    summary?: string;
    content: string;
    tags?: string[];
    flashcards?: Flashcard[];
    source: 'organized';
  }) => Promise<string>;
  onStartQuizFromChapter: (topic: string, sourceText: string) => void;
  onLogStudy: (subject: string, minutes: number, activityType: 'notes') => Promise<void>;
}

const EXPLAIN_MODES: Array<{ id: NcertExplainMode; label: string }> = [
  { id: 'full_notes', label: 'Full Notes' },
  { id: 'easy_explain', label: 'Easy Explain' },
  { id: 'key_points', label: 'Key Points & Formulas' },
  { id: 'ncert_qa', label: 'NCERT Q&A' },
  { id: 'quick_revision', label: '5-Min Revision' },
];

export function NcertLibraryView({
  defaultLanguage,
  onSaveFullNote,
  onStartQuizFromChapter,
  onLogStudy,
}: NcertLibraryViewProps) {
  const [selectedClassNum, setSelectedClassNum] = useState<number>(10);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<{
    book: NcertBook;
    classNum: number;
    chapterTitle: string;
    chapterNumber: number;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [mode, setMode] = useState<NcertExplainMode>('full_notes');
  const [explanation, setExplanation] = useState('');
  const [fullNotes, setFullNotes] = useState<FullChapterNotes | null>(null);
  const [flippedIndices, setFlippedIndices] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [doubtInput, setDoubtInput] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Cache chapter explanations and full notes in memory for snappy switching
  const cacheRef = useRef<Map<string, string>>(new Map());
  const fullNotesCacheRef = useRef<Map<string, FullChapterNotes>>(new Map());

  const activeClass: NcertClassLevel = useMemo(
    () => NCERT_CLASSES.find((c) => c.classNum === selectedClassNum) ?? NCERT_CLASSES[0],
    [selectedClassNum]
  );

  const activeBook: NcertBook | null = useMemo(
    () => activeClass.books.find((b) => b.id === selectedBookId) ?? null,
    [activeClass, selectedBookId]
  );

  // Cross-class search results
  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{
      classNum: number;
      book: NcertBook;
      chapterTitle: string;
      chapterNumber: number;
    }> = [];
    for (const cls of NCERT_CLASSES) {
      for (const book of cls.books) {
        book.chapters.forEach((ch, idx) => {
          if (
            ch.toLowerCase().includes(q) ||
            book.title.toLowerCase().includes(q) ||
            book.subject.toLowerCase().includes(q) ||
            `class ${cls.classNum}`.includes(q)
          ) {
            hits.push({
              classNum: cls.classNum,
              book,
              chapterTitle: ch,
              chapterNumber: idx + 1,
            });
          }
        });
      }
    }
    return hits.slice(0, 40);
  }, [search]);

  const fetchExplanation = async (
    target: { classNum: number; book: NcertBook; chapterTitle: string; chapterNumber: number },
    nextMode: NcertExplainMode,
    nextLang: StudyLanguage,
    doubt?: string
  ) => {
    const cacheKey = `${target.classNum}|${target.book.id}|${target.chapterNumber}|${nextMode}|${nextLang}`;
    setFlippedIndices({});

    if (nextMode === 'full_notes' && !doubt) {
      if (fullNotesCacheRef.current.has(cacheKey)) {
        const cached = fullNotesCacheRef.current.get(cacheKey)!;
        setFullNotes(cached);
        setExplanation(cached.content);
        setError('');
        return;
      }
      setLoading(true);
      setError('');
      try {
        const notes = await generateFullChapterNotes({
          classNum: target.classNum,
          bookTitle: target.book.title,
          subject: target.book.subject,
          chapterTitle: target.chapterTitle,
          chapterNumber: target.chapterNumber,
          language: nextLang,
        });
        setFullNotes(notes);
        setExplanation(notes.content);
        fullNotesCacheRef.current.set(cacheKey, notes);
        await onLogStudy(target.book.subject, 10, 'notes');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load full chapter notes right now.');
      } finally {
        setLoading(false);
      }
      return;
    }

    const effectiveMode: Exclude<NcertExplainMode, 'full_notes'> =
      nextMode === 'full_notes' ? 'easy_explain' : nextMode;

    if (!doubt && cacheRef.current.has(cacheKey)) {
      setFullNotes(null);
      setExplanation(cacheRef.current.get(cacheKey)!);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const text = await explainNcertChapter({
        classNum: target.classNum,
        bookTitle: target.book.title,
        subject: target.book.subject,
        chapterTitle: target.chapterTitle,
        chapterNumber: target.chapterNumber,
        mode: effectiveMode,
        language: nextLang,
        doubt,
      });
      setFullNotes(null);
      setExplanation(text);
      if (!doubt) {
        cacheRef.current.set(cacheKey, text);
      }
      await onLogStudy(target.book.subject, 6, 'notes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load explanation right now.');
    } finally {
      setLoading(false);
    }
  };

  const openChapter = (
    classNum: number,
    book: NcertBook,
    chapterTitle: string,
    chapterNumber: number
  ) => {
    if (audioRef.current) {
      audioRef.current.pause();
      setSpeaking(false);
    }
    const target = { classNum, book, chapterTitle, chapterNumber };
    setSelectedChapter(target);
    setSelectedClassNum(classNum);
    setSelectedBookId(book.id);
    setDoubtInput('');
    setExplanation('');
    setFullNotes(null);
    setFlippedIndices({});
    fetchExplanation(target, mode, language);
  };

  const handleModeChange = (nextMode: NcertExplainMode) => {
    setMode(nextMode);
    if (selectedChapter) {
      fetchExplanation(selectedChapter, nextMode, language);
    }
  };

  const handleLanguageChange = (nextLang: StudyLanguage) => {
    setLanguage(nextLang);
    if (selectedChapter) {
      fetchExplanation(selectedChapter, mode, nextLang);
    }
  };

  const handleAskDoubt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChapter || !doubtInput.trim() || loading) return;
    const d = doubtInput.trim();
    setDoubtInput('');
    fetchExplanation(selectedChapter, mode, language, d);
  };

  const handleListen = async () => {
    if (!explanation) return;
    if (speaking) {
      audioRef.current?.pause();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const { audioBase64, mimeType } = await synthesizeSpeech({
        text: explanation,
        language,
      });
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play();
    } catch (err) {
      setSpeaking(false);
      setError(err instanceof Error ? err.message : 'Could not play spoken audio.');
    }
  };

  const handleSaveNote = async () => {
    if (!selectedChapter || !explanation) return;
    await onSaveFullNote({
      title: fullNotes?.title || `Class ${selectedChapter.classNum} · ${selectedChapter.chapterTitle}`,
      subject: selectedChapter.book.subject,
      chapter: `Ch ${selectedChapter.chapterNumber}: ${selectedChapter.chapterTitle}`.slice(0, 100),
      summary: fullNotes?.summary || '',
      content: fullNotes?.content || explanation,
      tags: fullNotes?.tags || [`class-${selectedChapter.classNum}`, selectedChapter.book.subject.toLowerCase()],
      flashcards: fullNotes?.flashcards || [],
      source: 'organized',
    });
    setToast(fullNotes ? 'Saved full chapter notes & flashcards to Smart Notes' : 'Saved to Smart Notes');
    setTimeout(() => setToast(''), 2800);
  };

  const handleDownloadMarkdown = () => {
    if (!selectedChapter || !explanation) return;
    const header = `# Class ${selectedChapter.classNum} · ${selectedChapter.book.title}\n## Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.chapterTitle}\n\n`;
    const summaryBlock = fullNotes?.summary ? `### Summary\n${fullNotes.summary}\n\n` : '';
    const cardsBlock =
      fullNotes && fullNotes.flashcards.length > 0
        ? `\n\n## Flashcards\n${fullNotes.flashcards.map((c, i) => `${i + 1}. **Q:** ${c.q}\n   **A:** ${c.a}`).join('\n')}\n`
        : '';
    const blob = new Blob([`${header}${summaryBlock}${explanation}${cardsBlock}`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `class-${selectedChapter.classNum}-ch${selectedChapter.chapterNumber}-${selectedChapter.chapterTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header + Search */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            NCERT CBSE Books (Class 1–12)
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {NCERT_CLASSES.length} classes · {NCERT_TOTAL_BOOKS} textbooks · {NCERT_TOTAL_CHAPTERS} chapters — tap any chapter for full chapter notes and easy explanations.
          </p>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chapter, book, or class..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Chapter Explainer View */}
      {selectedChapter ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e4e7ec] flex flex-wrap items-start justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={() => {
                  if (audioRef.current) {
                    audioRef.current.pause();
                    setSpeaking(false);
                  }
                  setSelectedChapter(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to {selectedChapter.book.title} (Class {selectedChapter.classNum})
              </button>
              <p className="text-xs text-slate-500">
                Class {selectedChapter.classNum} · {selectedChapter.book.subject} · Chapter {selectedChapter.chapterNumber}
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-slate-900">
                {selectedChapter.chapterTitle}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-1 bg-slate-100 rounded-lg">
                {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleLanguageChange(lang)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {LANGUAGE_LABELS[lang]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleListen}
                disabled={!explanation || loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                {speaking ? 'Stop' : 'Listen'}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                disabled={!explanation || loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                disabled={!explanation || loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {fullNotes ? 'Save Full Notes' : 'Save Note'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartQuizFromChapter(
                    `Class ${selectedChapter.classNum} ${selectedChapter.book.subject}: ${selectedChapter.chapterTitle}`,
                    explanation || `${selectedChapter.book.title} - ${selectedChapter.chapterTitle}`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                <BrainCircuit className="w-3.5 h-3.5" />
                Practice Quiz
              </button>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="px-5 py-2.5 border-b border-[#e4e7ec] bg-[#f9fafb] flex items-center gap-1.5 overflow-x-auto">
            {EXPLAIN_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  mode === m.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="p-6 min-h-[340px]">
            {toast && (
              <p className="mb-4 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
                {toast}
              </p>
            )}
            {error && (
              <p className="mb-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
                {error}
              </p>
            )}

            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center text-center">
                <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
                <p className="text-sm font-medium text-slate-700">
                  {mode === 'full_notes'
                    ? `Writing complete chapter notes & flashcards in ${LANGUAGE_LABELS[language]} for Class ${selectedChapter.classNum}...`
                    : `Preparing easy explanation in ${LANGUAGE_LABELS[language]} for Class ${selectedChapter.classNum}...`}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {fullNotes?.summary && (
                  <div className="bg-[#f6f7f9] border border-[#e4e7ec] rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-600 mb-1">
                      Whole Chapter Summary
                      {fullNotes.tags.length > 0 ? ` · ${fullNotes.tags.join(', ')}` : ''}
                    </p>
                    <p className="text-sm text-slate-800 leading-relaxed">{fullNotes.summary}</p>
                  </div>
                )}

                <MarkdownView content={explanation} />

                {fullNotes && fullNotes.flashcards.length > 0 && (
                  <div className="pt-5 border-t border-[#e4e7ec]">
                    <p className="text-sm font-semibold text-slate-900 mb-3">
                      Chapter Flashcards ({fullNotes.flashcards.length}) · Tap to flip
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {fullNotes.flashcards.map((card, idx) => {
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

          {/* Follow-up Doubt Box */}
          <form
            onSubmit={handleAskDoubt}
            className="px-5 py-3.5 border-t border-[#e4e7ec] bg-[#f9fafb] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={doubtInput}
              onChange={(e) => setDoubtInput(e.target.value)}
              placeholder={`Ask any doubt from "${selectedChapter.chapterTitle}"...`}
              className="flex-1 px-3.5 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
            />
            <button
              type="submit"
              disabled={loading || !doubtInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </form>
        </div>
      ) : search.trim().length > 0 ? (
        /* Global Search Results */
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e4e7ec] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Search Results for &ldquo;{search.trim()}&rdquo;
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {searchResults.length} {searchResults.length === 1 ? 'chapter' : 'chapters'}
            </span>
          </div>
          {searchResults.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">
              No chapters matched that search. Try a subject name or simpler keyword.
            </p>
          ) : (
            <div className="divide-y divide-[#f1f5f9]">
              {searchResults.map((hit) => (
                <button
                  key={`${hit.classNum}-${hit.book.id}-${hit.chapterNumber}`}
                  type="button"
                  onClick={() => openChapter(hit.classNum, hit.book, hit.chapterTitle, hit.chapterNumber)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-blue-50/50 transition-colors text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {hit.chapterNumber}. {hit.chapterTitle}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Class {hit.classNum} · {hit.book.title} · {hit.book.subject}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Class 1-12 Cells + Book Cells + Chapter Cells */
        <div className="space-y-6">
          {/* All 12 Class Cells */}
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-3">Select Class (1 to 12)</p>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2.5">
              {NCERT_CLASSES.map((cls) => {
                const active = cls.classNum === selectedClassNum;
                return (
                  <button
                    key={cls.classNum}
                    type="button"
                    onClick={() => {
                      setSelectedClassNum(cls.classNum);
                      setSelectedBookId(null);
                    }}
                    className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-900 border-[#e4e7ec] hover:border-blue-300 hover:bg-blue-50/40'
                    }`}
                  >
                    <p className="font-display text-lg font-bold leading-none tabular-nums">
                      {cls.classNum}
                    </p>
                    <p className={`mt-1 text-[11px] font-medium ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {cls.books.length} books
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Book Cells OR Chapters Inside Selected Book */}
          {!activeBook ? (
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-slate-900">
                  Class {activeClass.classNum} NCERT Books · {activeClass.stage}
                </p>
                <span className="text-xs text-slate-500 tabular-nums">
                  {activeClass.books.reduce((s, b) => s + b.chapters.length, 0)} chapters
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {activeClass.books.map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setSelectedBookId(book.id)}
                    className="bg-white border border-[#e4e7ec] rounded-xl p-5 text-left hover:border-blue-300 hover:bg-blue-50/20 transition-colors flex flex-col justify-between min-h-[140px] cursor-pointer"
                  >
                    <div>
                      <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-3.5">
                        <BookOpen className="w-4.5 h-4.5" strokeWidth={1.75} />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 leading-snug">
                        {book.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {book.subject} · {book.chapters.length} chapters
                      </p>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                      Open Chapters
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 mb-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    All Class {activeClass.classNum} Books
                  </button>
                  <h2 className="text-lg font-bold text-slate-900">
                    {activeBook.title} · {activeBook.subject}
                  </h2>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  {activeBook.chapters.length} chapters · Tap any cell to learn easily
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {activeBook.chapters.map((chapterTitle, idx) => (
                  <button
                    key={`${activeBook.id}-${idx}`}
                    type="button"
                    onClick={() => openChapter(activeClass.classNum, activeBook, chapterTitle, idx + 1)}
                    className="bg-white border border-[#e4e7ec] rounded-xl p-4 text-left hover:border-blue-300 hover:bg-blue-50/30 transition-colors flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                        Chapter {String(idx + 1).padStart(2, '0')}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                        {chapterTitle}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-500">
                        Full notes · Easy explain · Q&amp;A
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
