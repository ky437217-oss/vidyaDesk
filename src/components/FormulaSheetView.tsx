import { useMemo, useRef, useState } from 'react';
import {
  Atom,
  FlaskConical,
  Sigma,
  Search,
  Check,
  Plus,
  X,
  Loader2,
  BookmarkPlus,
  Download,
  Copy,
  Printer,
  Eye,
  EyeOff,
  BrainCircuit,
  RotateCw,
  AlertTriangle,
  Star,
} from 'lucide-react';
import {
  FORMULA_SUBJECT_COUNTS,
  getPcmChaptersFor,
  PCM_CLASSES,
} from '../data/pcmChapters';
import { generateFormulaSheet } from '../lib/studyApi';
import type {
  FormulaSheet,
  FormulaSheetFocus,
  FormulaSubject,
} from '../lib/studyApi';
import type { Flashcard, SmartNote, StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS } from '../types/study';

interface FormulaSheetViewProps {
  defaultLanguage: StudyLanguage;
  savedNotes: SmartNote[];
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
  onOpenSavedNote: () => void;
  onStartQuizFromSheet: (topic: string, sourceText: string) => void;
  onLogStudy: (subject: string, minutes: number, activityType: 'notes') => Promise<void>;
}

const SUBJECTS: Array<{
  id: FormulaSubject;
  label: string;
  icon: typeof Atom;
  fourthFocusLabel: string;
}> = [
  { id: 'Physics', label: 'Physics', icon: Atom, fourthFocusLabel: 'Laws & Sign Rules' },
  { id: 'Chemistry', label: 'Chemistry', icon: FlaskConical, fourthFocusLabel: 'Reactions & Trends' },
  { id: 'Maths', label: 'Maths', icon: Sigma, fourthFocusLabel: 'Identities & Theorems' },
];

const MAX_CHAPTERS = 6;

function sheetToMarkdown(sheet: FormulaSheet): string {
  const lines: string[] = [
    `# ${sheet.title}`,
    `**${sheet.subject} · ${sheet.classLabel}**`,
    '',
  ];
  if (sheet.overview) {
    lines.push(sheet.overview, '');
  }
  for (const sec of sheet.sections) {
    lines.push(`## ${sec.heading}`);
    if (sec.chapter) lines.push(`*${sec.chapter}*`, '');
    for (const f of sec.formulas) {
      const star = f.highYield ? ' [High-Yield]' : '';
      lines.push(`### ${f.name}${star}`);
      lines.push(`\`\`\`\n${f.expression}\n\`\`\``);
      if (f.variables) lines.push(`- **Variables:** ${f.variables}`);
      if (f.unitOrCondition) lines.push(`- **Unit / Condition:** ${f.unitOrCondition}`);
      if (f.examTip) lines.push(`- **Exam Tip:** ${f.examTip}`);
      lines.push('');
    }
  }
  if (sheet.constants.length > 0) {
    lines.push('## Key Constants & Standard Values');
    lines.push('| Symbol | Quantity | Value | Note |');
    lines.push('| --- | --- | --- | --- |');
    for (const c of sheet.constants) {
      lines.push(`| ${c.symbol} | ${c.name} | ${c.value} | ${c.note} |`);
    }
    lines.push('');
  }
  if (sheet.commonTraps.length > 0) {
    lines.push('## Common Exam Traps');
    for (const trap of sheet.commonTraps) {
      lines.push(`- ${trap}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function FormulaSheetView({
  defaultLanguage,
  savedNotes,
  onSaveFullNote,
  onOpenSavedNote,
  onStartQuizFromSheet,
  onLogStudy,
}: FormulaSheetViewProps) {
  const [subject, setSubject] = useState<FormulaSubject>('Physics');
  const [classNum, setClassNum] = useState<number>(12);
  const [chapterQuery, setChapterQuery] = useState('');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [customTopic, setCustomTopic] = useState('');
  const [focus, setFocus] = useState<FormulaSheetFocus>('exam_sheet');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);

  const [sheet, setSheet] = useState<FormulaSheet | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Quick revision controls on generated sheet
  const [formulaFilter, setFormulaFilter] = useState('');
  const [highYieldOnly, setHighYieldOnly] = useState(false);
  const [recallMode, setRecallMode] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({});

  const cacheRef = useRef<Map<string, FormulaSheet>>(new Map());

  const subjectMeta = SUBJECTS.find((s) => s.id === subject) ?? SUBJECTS[0];

  const availableChapters = useMemo(() => {
    const list = getPcmChaptersFor(subject, classNum);
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) => c.title.toLowerCase().includes(q) || c.bookTitle.toLowerCase().includes(q)
    );
  }, [subject, classNum, chapterQuery]);

  const savedFormulaSheets = useMemo(
    () =>
      savedNotes
        .filter((n) => n.tags.some((t) => t.toLowerCase() === 'formula-sheet'))
        .slice(0, 6),
    [savedNotes]
  );

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleSubjectSwitch = (next: FormulaSubject) => {
    setSubject(next);
    setSelectedChapters([]);
    setChapterQuery('');
    setError('');
  };

  const handleClassSwitch = (nextClass: number) => {
    setClassNum(nextClass);
    setSelectedChapters([]);
    setChapterQuery('');
    setError('');
  };

  const toggleChapter = (title: string) => {
    setSelectedChapters((prev) => {
      if (prev.includes(title)) return prev.filter((c) => c !== title);
      if (prev.length >= MAX_CHAPTERS) {
        setError(`Select up to ${MAX_CHAPTERS} chapters per formula sheet for fast revision.`);
        return prev;
      }
      setError('');
      return [...prev, title];
    });
  };

  const handleAddCustomTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTopic.trim();
    if (!cleaned) return;
    if (selectedChapters.includes(cleaned)) {
      setCustomTopic('');
      return;
    }
    if (selectedChapters.length >= MAX_CHAPTERS) {
      setError(`Select up to ${MAX_CHAPTERS} chapters or topics per sheet.`);
      return;
    }
    setSelectedChapters((prev) => [...prev, cleaned]);
    setCustomTopic('');
    setError('');
  };

  const handleGenerate = async (forceRefresh = false) => {
    if (selectedChapters.length === 0) {
      setError('Pick at least one chapter or add a custom topic to generate your formula sheet.');
      return;
    }
    const cacheKey = `${subject}|${classNum}|${focus}|${language}|${[...selectedChapters].sort().join('||')}`;
    setRevealedKeys({});
    setFlippedCards({});
    setFormulaFilter('');
    setHighYieldOnly(false);

    if (!forceRefresh && cacheRef.current.has(cacheKey)) {
      setSheet(cacheRef.current.get(cacheKey)!);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await generateFormulaSheet({
        subject,
        classNum,
        chapters: selectedChapters,
        focus,
        language,
      });
      setSheet(result);
      cacheRef.current.set(cacheKey, result);
      await onLogStudy(subject, 8, 'notes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate formula sheet right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!sheet) return;
    try {
      await navigator.clipboard.writeText(sheetToMarkdown(sheet));
      showNotice('Formula sheet copied to clipboard');
    } catch {
      setError('Could not copy automatically. Use Download instead.');
    }
  };

  const handleDownloadMarkdown = () => {
    if (!sheet) return;
    const blob = new Blob([sheetToMarkdown(sheet)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheet.subject.toLowerCase()}-formula-sheet-${sheet.classLabel.toLowerCase().replace(/\s+/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveSheet = async () => {
    if (!sheet) return;
    const md = sheetToMarkdown(sheet);
    await onSaveFullNote({
      title: sheet.title,
      subject: sheet.subject,
      chapter: selectedChapters.slice(0, 2).join(', ').slice(0, 100),
      summary: sheet.overview || `Quick revision ${sheet.subject} formula sheet (${sheet.classLabel})`,
      content: md.slice(0, 15000),
      tags: Array.from(new Set(['formula-sheet', ...sheet.tags])).slice(0, 10),
      flashcards: sheet.flashcards.slice(0, 12),
      source: 'organized',
    });
    showNotice('Saved formula sheet & flashcards to Smart Notes');
  };

  const totalFormulaCount = useMemo(
    () => (sheet ? sheet.sections.reduce((acc, s) => acc + s.formulas.length, 0) : 0),
    [sheet]
  );

  const highYieldCount = useMemo(
    () =>
      sheet
        ? sheet.sections.reduce(
            (acc, s) => acc + s.formulas.filter((f) => f.highYield).length,
            0
          )
        : 0,
    [sheet]
  );

  const filteredSections = useMemo(() => {
    if (!sheet) return [];
    const q = formulaFilter.trim().toLowerCase();
    return sheet.sections
      .map((sec) => ({
        ...sec,
        formulas: sec.formulas.filter((f) => {
          if (highYieldOnly && !f.highYield) return false;
          if (!q) return true;
          return (
            f.name.toLowerCase().includes(q) ||
            f.expression.toLowerCase().includes(q) ||
            f.variables.toLowerCase().includes(q) ||
            f.examTip.toLowerCase().includes(q) ||
            sec.heading.toLowerCase().includes(q) ||
            sec.chapter.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((sec) => sec.formulas.length > 0);
  }, [sheet, formulaFilter, highYieldOnly]);

  const focusOptions: Array<{ id: FormulaSheetFocus; label: string }> = [
    { id: 'exam_sheet', label: 'Complete Exam Sheet' },
    { id: 'constants_si', label: 'Constants & SI Units' },
    { id: 'shortcuts_tricks', label: 'Shortcuts & Tricks' },
    { id: 'reactions_identities', label: subjectMeta.fourthFocusLabel },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Formula Sheet Generator
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            Physics ({FORMULA_SUBJECT_COUNTS.Physics} ch) · Chemistry ({FORMULA_SUBJECT_COUNTS.Chemistry} ch) · Maths ({FORMULA_SUBJECT_COUNTS.Maths} ch) — pick chapters for a printable revision sheet.
          </p>
        </div>

        {/* Language Segmented Control */}
        <div className="flex items-center p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>
      </div>

      {/* Two-zone layout: Builder Rail + Formula Sheet Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Builder Control Rail */}
        <section className="no-print lg:col-span-4 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-5 lg:sticky lg:top-6">
          {/* Subject Selector */}
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">Subject</p>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {SUBJECTS.map((s) => {
                const Icon = s.icon;
                const active = subject === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSubjectSwitch(s.id)}
                    className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Class Selector */}
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">NCERT Class</p>
            <div className="grid grid-cols-7 gap-1">
              {PCM_CLASSES.map((cls) => {
                const active = classNum === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleClassSwitch(cls)}
                    className={`py-2 text-xs font-semibold rounded-lg border transition-colors tabular-nums cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-[#e4e7ec] hover:border-blue-300 hover:bg-blue-50/40'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chapter Picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-600">
                Chapters ({selectedChapters.length}/{MAX_CHAPTERS})
              </p>
              <div className="flex items-center gap-2.5">
                {availableChapters.length > 0 && selectedChapters.length < Math.min(availableChapters.length, MAX_CHAPTERS) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedChapters((prev) => {
                        const merged = [...prev];
                        for (const ch of availableChapters) {
                          if (merged.length >= MAX_CHAPTERS) break;
                          if (!merged.includes(ch.title)) merged.push(ch.title);
                        }
                        return merged;
                      });
                      setError('');
                    }}
                    className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Select top {Math.min(availableChapters.length, MAX_CHAPTERS)}
                  </button>
                )}
                {selectedChapters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedChapters([])}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={chapterQuery}
                onChange={(e) => setChapterQuery(e.target.value)}
                placeholder={`Filter Class ${classNum} ${subject} chapters...`}
                className="w-full pl-8 pr-3 py-2 text-xs border border-[#d0d5dd] rounded-lg bg-white"
              />
            </div>

            <div className="max-h-56 overflow-y-auto border border-[#e4e7ec] rounded-lg divide-y divide-[#f1f5f9]">
              {availableChapters.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  No matching NCERT chapters found. Add a custom topic below.
                </p>
              ) : (
                availableChapters.map((ch) => {
                  const checked = selectedChapters.includes(ch.title);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChapter(ch.title)}
                      className={`w-full px-3 py-2.5 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                        checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-[#d0d5dd] bg-white'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" strokeWidth={2.5} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-slate-900 leading-snug">
                          {ch.title}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {ch.bookTitle} · Ch {ch.chapterNumber}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Add Custom Topic */}
            <form onSubmit={handleAddCustomTopic} className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Or add custom topic (e.g. Named Reactions)"
                className="flex-1 min-w-0 px-3 py-2 text-xs border border-[#d0d5dd] rounded-lg bg-white"
              />
              <button
                type="submit"
                disabled={!customTopic.trim()}
                aria-label="Add custom topic"
                className="p-2 text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {/* Selected Chapters Text List */}
            {selectedChapters.length > 0 && (
              <div className="mt-3 pt-3 border-t border-[#f1f5f9] space-y-1.5">
                {selectedChapters.map((title) => (
                  <div key={title} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-800 truncate">{title}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedChapters((prev) => prev.filter((c) => c !== title))}
                      aria-label={`Remove ${title}`}
                      className="text-slate-400 hover:text-slate-800 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sheet Focus Style */}
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">Revision Style</p>
            <select
              value={focus}
              onChange={(e) => setFocus(e.target.value as FormulaSheetFocus)}
              aria-label="Revision style"
              className="w-full px-3 py-2 text-xs font-medium text-slate-800 border border-[#d0d5dd] rounded-lg bg-white"
            >
              {focusOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Generate Button */}
          <button
            type="button"
            onClick={() => handleGenerate(false)}
            disabled={loading || selectedChapters.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Building Formula Sheet...
              </>
            ) : (
              'Generate Formula Sheet'
            )}
          </button>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Saved Formula Sheets Quick Access */}
          {savedFormulaSheets.length > 0 && (
            <div className="pt-4 border-t border-[#e4e7ec]">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-slate-600">Saved Formula Sheets</p>
                <button
                  type="button"
                  onClick={onOpenSavedNote}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  Open Notes
                </button>
              </div>
              <div className="divide-y divide-[#f1f5f9]">
                {savedFormulaSheets.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={onOpenSavedNote}
                    className="w-full py-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-900 truncate">{n.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {n.subject}
                      {n.chapter ? ` · ${n.chapter}` : ''}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right Formula Sheet Canvas */}
        <section className="lg:col-span-8 min-w-0">
          {loading ? (
            <div className="bg-white border border-[#e4e7ec] rounded-xl py-24 px-6 flex flex-col items-center justify-center text-center">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
              <p className="text-sm font-semibold text-slate-900">
                Compiling {subject} formulas for {selectedChapters.length} {selectedChapters.length === 1 ? 'chapter' : 'chapters'}...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Grouping equations, SI units, standard constants, and common exam traps in {LANGUAGE_LABELS[language]}.
              </p>
            </div>
          ) : !sheet ? (
            <div className="bg-white border border-[#e4e7ec] rounded-xl p-8 sm:p-10">
              <p className="text-xs font-semibold text-blue-700 mb-2">Quick Exam Revision</p>
              <h2 className="text-xl font-bold text-slate-900">
                Build a crisp, printable PCM formula sheet
              </h2>
              <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
                Select up to {MAX_CHAPTERS} chapters from Class 6–12 NCERT Physics, Chemistry, or Maths on the left (or type your own exam topics). VidyaDesk organizes every essential formula, unit, constant, and exam trap into one clean sheet you can blur for recall testing or print directly.
              </p>

              {/* Quick Starter Presets */}
              <div className="mt-7 pt-6 border-t border-[#e4e7ec]">
                <p className="text-xs font-semibold text-slate-500 mb-3">Popular quick-start combinations</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      subj: 'Physics' as FormulaSubject,
                      cls: 12,
                      label: 'Class 12 Electrostatics',
                      chapters: [
                        'Electric Charges and Fields',
                        'Electrostatic Potential and Capacitance',
                        'Current Electricity',
                      ],
                    },
                    {
                      subj: 'Chemistry' as FormulaSubject,
                      cls: 12,
                      label: 'Class 12 Physical Chem',
                      chapters: ['Solutions', 'Electrochemistry', 'Chemical Kinetics'],
                    },
                    {
                      subj: 'Maths' as FormulaSubject,
                      cls: 12,
                      label: 'Class 12 Calculus Core',
                      chapters: [
                        'Continuity and Differentiability',
                        'Application of Derivatives',
                        'Integrals',
                      ],
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSubject(preset.subj);
                        setClassNum(preset.cls);
                        setSelectedChapters(preset.chapters);
                        setError('');
                      }}
                      className="p-4 text-left border border-[#e4e7ec] rounded-xl hover:border-blue-300 hover:bg-blue-50/30 transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-medium text-blue-700">{preset.subj}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{preset.label}</p>
                      <p className="mt-1 text-xs text-slate-500 tabular-nums">
                        {preset.chapters.length} chapters
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="print-sheet bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
              {/* Sheet Header */}
              <div className="px-6 py-5 border-b border-[#e4e7ec] flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 tabular-nums">
                      {sheet.subject} · {sheet.classLabel} · {totalFormulaCount} formulas
                      {highYieldCount > 0 ? ` · ${highYieldCount} high-yield` : ''}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">{sheet.title}</h2>
                    {sheet.overview && (
                      <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-2xl">
                        {sheet.overview}
                      </p>
                    )}
                  </div>

                  {/* Sheet Actions */}
                  <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMarkdown}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveSheet}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartQuizFromSheet(sheet.title, sheetToMarkdown(sheet).slice(0, 12000))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BrainCircuit className="w-3.5 h-3.5" />
                      Quiz Me
                    </button>
                  </div>
                </div>

                {toast && (
                  <p className="no-print text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
                    {toast}
                  </p>
                )}

                {/* Revision Toolbar: Filter, High-Yield, Recall Mode */}
                <div className="no-print flex flex-wrap items-center gap-2 pt-3 border-t border-[#f1f5f9]">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={formulaFilter}
                      onChange={(e) => setFormulaFilter(e.target.value)}
                      placeholder="Filter formulas, symbols, or chapters..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#d0d5dd] rounded-lg bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setHighYieldOnly((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      highYieldOnly
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-[#d0d5dd] hover:bg-slate-50'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" />
                    High-Yield Only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecallMode((v) => !v);
                      setRevealedKeys({});
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      recallMode
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-[#d0d5dd] hover:bg-slate-50'
                    }`}
                  >
                    {recallMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {recallMode ? 'Exit Recall Test' : 'Recall Test Mode'}
                  </button>
                </div>
              </div>

              {/* Formula Sections */}
              <div className="p-6 space-y-8">
                {filteredSections.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-8">
                    No formulas match the current filter. Clear the search or turn off High-Yield Only.
                  </p>
                ) : (
                  filteredSections.map((sec, sIdx) => (
                    <div key={`${sec.heading}-${sIdx}`} className="space-y-3.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#e4e7ec]">
                        <h3 className="text-base font-bold text-slate-900">
                          {String(sIdx + 1).padStart(2, '0')}. {sec.heading}
                        </h3>
                        <span className="text-xs text-slate-500">{sec.chapter}</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {sec.formulas.map((f, fIdx) => {
                          const key = `${sIdx}-${fIdx}`;
                          const hidden = recallMode && !revealedKeys[key];
                          return (
                            <div
                              key={key}
                              onClick={() => {
                                if (recallMode) {
                                  setRevealedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
                                }
                              }}
                              className={`p-4 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] flex flex-col justify-between ${
                                recallMode ? 'cursor-pointer hover:border-blue-300' : ''
                              }`}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                                    {f.name}
                                  </p>
                                  {f.highYield && (
                                    <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap shrink-0">
                                      High-yield
                                    </span>
                                  )}
                                </div>

                                <div
                                  className={`mt-2.5 px-3 py-2.5 rounded-lg bg-white border border-[#e4e7ec] font-mono text-sm font-semibold text-slate-900 tabular-nums overflow-x-auto select-all ${
                                    hidden ? 'blur-sm select-none text-slate-400' : ''
                                  }`}
                                >
                                  {hidden ? 'Tap to reveal formula' : f.expression}
                                </div>

                                {!hidden && (
                                  <div className="mt-2.5 space-y-1 text-xs text-slate-600 leading-relaxed">
                                    {f.variables && (
                                      <p>
                                        <span className="font-medium text-slate-800">Where:</span> {f.variables}
                                      </p>
                                    )}
                                    {f.unitOrCondition && (
                                      <p>
                                        <span className="font-medium text-slate-800">Unit / Rule:</span> {f.unitOrCondition}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>

                              {!hidden && f.examTip && (
                                <p className="mt-3 pt-2.5 border-t border-[#e4e7ec] text-xs text-blue-800 leading-snug">
                                  Tip: {f.examTip}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}

                {/* Key Constants & Standard Values Table */}
                {sheet.constants.length > 0 && (
                  <div className="pt-4 border-t border-[#e4e7ec]">
                    <h3 className="text-base font-bold text-slate-900 mb-3">
                      Key Constants &amp; Standard Values
                    </h3>
                    <div className="overflow-x-auto border border-[#e4e7ec] rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#f6f7f9] border-b border-[#e4e7ec] text-slate-600">
                            <th className="py-2.5 px-3.5 font-semibold">Symbol</th>
                            <th className="py-2.5 px-3.5 font-semibold">Quantity</th>
                            <th className="py-2.5 px-3.5 font-semibold">Value</th>
                            <th className="py-2.5 px-3.5 font-semibold">Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1f5f9]">
                          {sheet.constants.map((c, idx) => (
                            <tr key={`${c.symbol}-${idx}`} className="bg-white">
                              <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                {c.symbol}
                              </td>
                              <td className="py-2.5 px-3.5 font-medium text-slate-800">{c.name}</td>
                              <td className="py-2.5 px-3.5 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                                {c.value}
                              </td>
                              <td className="py-2.5 px-3.5 text-slate-500">{c.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Common Exam Traps */}
                {sheet.commonTraps.length > 0 && (
                  <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/80">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Common Exam Traps to Avoid
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-5 leading-relaxed">
                      {sheet.commonTraps.map((trap, i) => (
                        <li key={i}>{trap}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Formula Recall Flashcards */}
                {sheet.flashcards.length > 0 && (
                  <div className="no-print pt-4 border-t border-[#e4e7ec]">
                    <p className="text-sm font-semibold text-slate-900 mb-3">
                      Formula Flashcards ({sheet.flashcards.length}) · Tap to flip
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {sheet.flashcards.map((card, idx) => {
                        const flipped = Boolean(flippedCards[idx]);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setFlippedCards((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className={`text-left p-4 rounded-xl border transition-colors min-h-[104px] flex flex-col justify-between cursor-pointer ${
                              flipped
                                ? 'bg-blue-50 border-blue-200'
                                : 'bg-white border-[#e4e7ec] hover:bg-slate-50'
                            }`}
                          >
                            <div>
                              <p className="text-xs font-medium text-slate-500 mb-1.5">
                                {flipped ? 'Formula' : `Prompt ${idx + 1}`}
                              </p>
                              <p
                                className={`text-sm text-slate-900 leading-relaxed ${
                                  flipped ? 'font-mono font-semibold tabular-nums' : ''
                                }`}
                              >
                                {flipped ? card.a : card.q}
                              </p>
                            </div>
                            <span className="mt-3 inline-flex items-center gap-1 text-xs text-blue-700 font-medium">
                              <RotateCw className="w-3 h-3" />
                              {flipped ? 'Show prompt' : 'Reveal formula'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
