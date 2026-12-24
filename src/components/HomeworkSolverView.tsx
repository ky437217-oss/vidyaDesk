import { useState, useRef } from 'react';
import { ImagePlus, X, Loader2, BookmarkPlus, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { HomeworkSolution, StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS } from '../types/study';
import { solveHomework } from '../lib/studyApi';

interface HomeworkSolverViewProps {
  defaultLanguage: StudyLanguage;
  onSaveToNotes: (title: string, subject: string, content: string, source: 'homework') => Promise<void>;
  onLogStudy: (subject: string, minutes: number, activityType: 'homework') => Promise<void>;
}

const HOMEWORK_SUBJECTS = ['Maths', 'Science', 'Physics', 'Chemistry', 'Biology', 'English'];

export function HomeworkSolverView({
  defaultLanguage,
  onSaveToNotes,
  onLogStudy,
}: HomeworkSolverViewProps) {
  const [subject, setSubject] = useState('Maths');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [question, setQuestion] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [solution, setSolution] = useState<HomeworkSolution | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleImageSelect = (file: File | null) => {
    if (!file) return;
    setError('');
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError('Please upload a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Image is larger than 6 MB. Please use a smaller photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImagePreview(dataUrl);
      setImageMimeType(file.type);
      setImageBase64(dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleSolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() && !imageBase64) {
      setError('Please enter your homework question or upload a photo of it.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await solveHomework({
        subject,
        question: question.trim(),
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        language,
      });
      setSolution(res);
      await onLogStudy(subject, 8, 'homework');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not solve this problem.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!solution) return;
    const md = [
      `## Problem\n${solution.detectedProblem}`,
      `## Concept Used\n${solution.conceptUsed}`,
      `## Step-by-Step Solution\n${solution.steps
        .map((s, i) => `### ${i + 1}. ${s.title}\n${s.work}\n\n**Why:** ${s.whyItWorks}`)
        .join('\n\n')}`,
      `## Final Answer\n**${solution.finalAnswer}**`,
      `## Common Mistake to Avoid\n${solution.commonMistake}`,
      `## Practice Question\n${solution.practiceQuestion}`,
    ].join('\n\n');
    await onSaveToNotes(solution.detectedProblem.slice(0, 80), subject, md, 'homework');
    setToast('Solution saved to Smart Notes');
    setTimeout(() => setToast(''), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Homework Solver</h1>
          <p className="mt-1 text-sm text-slate-600">
            Understand the &ldquo;kyun aur kaise&rdquo; behind every Maths, Science, or English solution.
          </p>
        </div>

        <div className="flex items-center p-1 bg-slate-100 rounded-lg self-start" role="group" aria-label="Language">
          {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Form */}
        <form onSubmit={handleSolve} className="lg:col-span-5 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">Subject</label>
            <div className="flex flex-wrap gap-1.5">
              {HOMEWORK_SUBJECTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubject(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    subject === s
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-[#d0d5dd] hover:bg-slate-50'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Question</label>
            <textarea
              rows={5}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Solve 2x^2 - 7x + 3 = 0 by splitting the middle term, or explain why sky appears blue..."
              className="w-full px-3.5 py-2.5 text-sm border border-[#d0d5dd] rounded-lg resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Photo of Problem (optional)</label>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleImageSelect(e.target.files?.[0] ?? null)}
            />
            {imagePreview ? (
              <div className="relative rounded-lg overflow-hidden border border-[#e4e7ec] bg-slate-50">
                <img src={imagePreview} alt="Homework problem preview" className="max-h-48 w-full object-contain" />
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview('');
                    setImageBase64('');
                    setImageMimeType('');
                    if (fileRef.current) fileRef.current.value = '';
                  }}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 p-1.5 bg-white/95 text-slate-700 rounded-lg border border-[#d0d5dd] hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-4 border border-dashed border-[#d0d5dd] rounded-lg text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                Upload photo (PNG / JPG)
              </button>
            )}
          </div>

          {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? 'Working through steps...' : 'Solve Step by Step'}
          </button>
        </form>

        {/* Step-by-Step Solution Output */}
        <div className="lg:col-span-7 bg-white border border-[#e4e7ec] rounded-xl p-6 min-h-[420px]">
          {!solution && !loading && (
            <div className="h-full flex flex-col items-center justify-center text-center py-20">
              <p className="text-base font-semibold text-slate-800">Step-by-step coach ready</p>
              <p className="mt-1.5 text-sm text-slate-500 max-w-sm">
                Enter a Maths equation, Science numerical, or English grammar question—or snap a photo of your notebook.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-24 flex flex-col items-center justify-center text-center">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
              <p className="text-sm font-medium text-slate-700">Breaking down every step in {LANGUAGE_LABELS[language]}...</p>
            </div>
          )}

          {solution && !loading && (
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#e4e7ec]">
                <div>
                  <p className="text-xs font-medium text-blue-700">{subject} · {solution.conceptUsed}</p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">{solution.detectedProblem}</h2>
                </div>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save Note
                </button>
              </div>

              {toast && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{toast}</p>
              )}

              <div className="space-y-4">
                {solution.steps.map((step, idx) => (
                  <div key={idx} className="pb-4 border-b border-[#f1f5f9] last:border-b-0">
                    <p className="text-sm font-semibold text-slate-900">
                      <span className="font-mono text-blue-700 mr-2 tabular-nums">0{idx + 1}.</span>
                      {step.title}
                    </p>
                    <p className="mt-1.5 font-mono text-sm text-slate-800 bg-[#f6f7f9] rounded-lg px-3.5 py-2.5 whitespace-pre-wrap">
                      {step.work}
                    </p>
                    <p className="mt-2 text-sm text-slate-600">
                      <span className="font-medium text-slate-800">Kyun / Why:</span> {step.whyItWorks}
                    </p>
                  </div>
                ))}
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-emerald-800">Final Answer</p>
                  <p className="mt-0.5 text-base font-semibold text-emerald-950">{solution.finalAnswer}</p>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-amber-800">Common Mistake to Avoid</p>
                  <p className="mt-0.5 text-sm text-amber-950">{solution.commonMistake}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-[#e4e7ec]">
                <p className="text-xs font-semibold text-slate-700">Try a Similar Practice Question</p>
                <p className="mt-1 text-sm text-slate-800">{solution.practiceQuestion}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
