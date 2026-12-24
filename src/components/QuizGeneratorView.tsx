import { useState, useEffect } from 'react';
import { Loader2, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import type {
  GeneratedQuiz,
  QuizDifficulty,
  QuizQuestionType,
  QuizResult,
  StudyLanguage,
} from '../types/study';
import { LANGUAGE_LABELS, SUBJECT_OPTIONS } from '../types/study';
import { generateQuiz } from '../lib/studyApi';

interface QuizGeneratorViewProps {
  quizResults: QuizResult[];
  defaultLanguage: StudyLanguage;
  seedContext?: { topic: string; sourceText: string } | null;
  onClearSeed?: () => void;
  onRecordResult: (input: {
    topic: string;
    subject: string;
    difficulty: QuizDifficulty;
    language: StudyLanguage;
    score: number;
    totalQuestions: number;
    correctCount: number;
    weakTopics: string[];
  }) => Promise<void>;
  onLogStudy: (subject: string, minutes: number, activityType: 'quiz') => Promise<void>;
}

export function QuizGeneratorView({
  quizResults,
  defaultLanguage,
  seedContext,
  onClearSeed,
  onRecordResult,
  onLogStudy,
}: QuizGeneratorViewProps) {
  const [topic, setTopic] = useState(seedContext?.topic ?? '');
  const [sourceText, setSourceText] = useState(seedContext?.sourceText ?? '');
  const [subject, setSubject] = useState('Maths');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('medium');
  const [count, setCount] = useState(5);
  const [questionType, setQuestionType] = useState<QuizQuestionType | 'mixed'>('mixed');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState<GeneratedQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [shortSelfGrade, setShortSelfGrade] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [savedScore, setSavedScore] = useState<number | null>(null);

  useEffect(() => {
    if (seedContext) {
      setTopic(seedContext.topic);
      setSourceText(seedContext.sourceText);
      onClearSeed?.();
    }
  }, [seedContext, onClearSeed]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() && !sourceText.trim()) {
      setError('Enter a chapter/topic or paste material to create practice questions.');
      return;
    }
    setError('');
    setLoading(true);
    setQuiz(null);
    setAnswers({});
    setShortSelfGrade({});
    setSubmitted(false);
    setSavedScore(null);
    try {
      const generated = await generateQuiz({
        topic: topic.trim(),
        subject,
        difficulty,
        count,
        questionType,
        language,
        sourceText: sourceText.trim() || undefined,
      });
      setQuiz(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quiz || submitted) return;
    let correct = 0;
    const weakSet = new Set<string>();

    for (const q of quiz.questions) {
      const userAns = (answers[q.id] || '').trim().toLowerCase();
      const target = (q.correctAnswer || '').trim().toLowerCase();
      let isRight = false;
      if (q.type === 'short_answer') {
        if (shortSelfGrade[q.id] !== undefined) {
          isRight = shortSelfGrade[q.id];
        } else {
          isRight = userAns.length > 0 && target.includes(userAns.slice(0, Math.min(8, userAns.length)));
        }
      } else {
        isRight = userAns === target;
      }
      if (isRight) {
        correct += 1;
      } else if (q.subtopic) {
        weakSet.add(q.subtopic);
      }
    }

    const total = quiz.questions.length;
    const score = Math.round((correct / total) * 100);
    setSubmitted(true);
    setSavedScore(score);

    await onRecordResult({
      topic: quiz.title || topic || 'Practice Quiz',
      subject: quiz.subject || subject,
      difficulty,
      language,
      score,
      totalQuestions: total,
      correctCount: correct,
      weakTopics: Array.from(weakSet).slice(0, 10),
    });
    await onLogStudy(quiz.subject || subject, Math.max(5, total * 2), 'quiz');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Quiz Generator</h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate MCQs, True/False, and short-answer practice sets from any chapter.
          </p>
        </div>

        <div className="flex items-center p-1 bg-slate-100 rounded-lg self-start">
          {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>
      </div>

      {!quiz ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleGenerate} className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Configure Practice Quiz</h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Chapter / Topic</label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Quadratic Equations, Electricity, Tenses..."
                className="w-full px-3.5 py-2 text-sm border border-[#d0d5dd] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
                >
                  {SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                  className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Questions</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white tabular-nums"
                >
                  {[3, 5, 7, 10].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Question Format</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'mixed', label: 'Mixed' },
                  { id: 'mcq', label: 'MCQs' },
                  { id: 'true_false', label: 'True / False' },
                  { id: 'short_answer', label: 'Short Answer' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuestionType(opt.id as QuizQuestionType | 'mixed')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      questionType === opt.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-[#d0d5dd] hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Optional Source Notes / Passage</label>
              <textarea
                rows={4}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste chapter notes to base questions strictly on your syllabus..."
                className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg resize-none"
              />
            </div>

            {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Generating questions...' : 'Generate Practice Quiz'}
            </button>
          </form>

          {/* Past Attempts History */}
          <div className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e4e7ec]">
              <h2 className="text-base font-semibold text-slate-900">Recent Attempts</h2>
              <p className="text-xs text-slate-500">All completed quizzes feed your Progress Dashboard</p>
            </div>
            {quizResults.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Complete your first quiz to build an accuracy history.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#e4e7ec] text-left text-xs font-medium text-slate-500">
                      <th className="px-5 py-3">Topic</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f5f9]">
                    {quizResults.slice(0, 10).map((res) => (
                      <tr key={res.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900 max-w-[220px] truncate">{res.topic}</td>
                        <td className="px-4 py-3 text-slate-600">{res.subject}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {res.score}% ({res.correctCount}/{res.totalQuestions})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#e4e7ec]">
            <div>
              <p className="text-xs font-medium text-blue-700">
                {quiz.subject} · {difficulty} · {quiz.questions.length} questions
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">{quiz.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setQuiz(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Quiz
            </button>
          </div>

          {submitted && savedScore !== null && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-blue-950 tabular-nums">
                  Final Score: {savedScore}%
                </p>
                <p className="text-xs text-blue-800">
                  Saved to your Progress Dashboard. Review the explanations below for every question.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-6">
            {quiz.questions.map((q, idx) => {
              const userVal = answers[q.id] || '';
              const isCorrect =
                q.type === 'short_answer'
                  ? Boolean(shortSelfGrade[q.id])
                  : userVal.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();

              return (
                <div key={q.id} className="pb-6 border-b border-[#f1f5f9] last:border-b-0 space-y-3">
                  <p className="text-xs font-medium text-slate-500">
                    Question {idx + 1} · {q.subtopic}
                  </p>
                  <p className="text-base font-medium text-slate-900">{q.question}</p>

                  {q.type !== 'short_answer' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt) => {
                        const selected = userVal === opt;
                        const isAnswer = opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                        let cls = 'border-[#d0d5dd] bg-white text-slate-800 hover:bg-slate-50';
                        if (submitted) {
                          if (isAnswer) cls = 'border-emerald-400 bg-emerald-50 text-emerald-950';
                          else if (selected && !isAnswer) cls = 'border-rose-400 bg-rose-50 text-rose-950';
                        } else if (selected) {
                          cls = 'border-blue-600 bg-blue-50 text-blue-950';
                        }
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                            className={`text-left px-4 py-2.5 text-sm border rounded-lg transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        disabled={submitted}
                        value={userVal}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your short answer..."
                        className="w-full px-3.5 py-2 text-sm border border-[#d0d5dd] rounded-lg resize-none"
                      />
                      {!submitted && (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(shortSelfGrade[q.id])}
                            onChange={(e) => setShortSelfGrade((prev) => ({ ...prev, [q.id]: e.target.checked }))}
                            className="accent-blue-600"
                          />
                          Count my written answer after comparing
                        </label>
                      )}
                    </div>
                  )}

                  {submitted && (
                    <div className={`rounded-lg p-3.5 text-sm flex items-start gap-2.5 ${isCorrect ? 'bg-emerald-50 text-emerald-950' : 'bg-slate-50 text-slate-800 border border-[#e4e7ec]'}`}>
                      {isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-medium">Answer: {q.correctAnswer}</p>
                        <p className="mt-1 text-slate-700">{q.explanation}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!submitted && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleSubmitQuiz}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Submit Quiz &amp; Save Score
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
