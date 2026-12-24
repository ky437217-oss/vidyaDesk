import { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import {
  Flame,
  Target,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Settings,
  ArrowRight,
} from 'lucide-react';
import type {
  QuizResult,
  SmartNote,
  StudyLanguage,
  StudySession,
  StudyTask,
  UserProfile,
  WorkspaceTab,
} from '../types/study';
import {
  getPastDateString,
  getTodayDateString,
  LANGUAGE_LABELS,
} from '../types/study';

interface OverviewDashboardProps {
  profile: UserProfile;
  tasks: StudyTask[];
  notes: SmartNote[];
  quizResults: QuizResult[];
  sessions: StudySession[];
  onNavigate: (tab: WorkspaceTab) => void;
  onToggleTask: (taskId: string, completed: boolean) => Promise<void>;
  onLogSession: (subject: string, minutes: number, activityType?: StudySession['activityType']) => Promise<void>;
  onSaveProfile: (updates: {
    displayName: string;
    preferredLanguage: StudyLanguage;
    dailyGoalMinutes: number;
    examName: string;
    examDate: string;
  }) => Promise<void>;
}

function calculateStreak(sessions: StudySession[]): number {
  const uniqueDates = new Set(sessions.map((s) => s.date));
  let streak = 0;
  let offset = 0;
  if (!uniqueDates.has(getTodayDateString())) {
    offset = 1;
  }
  while (uniqueDates.has(getPastDateString(offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

export function OverviewDashboard({
  profile,
  tasks,
  notes,
  quizResults,
  sessions,
  onNavigate,
  onToggleTask,
  onLogSession,
  onSaveProfile,
}: OverviewDashboardProps) {
  const today = getTodayDateString();
  const [showSettings, setShowSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    displayName: profile.displayName,
    preferredLanguage: profile.preferredLanguage,
    dailyGoalMinutes: profile.dailyGoalMinutes,
    examName: profile.examName,
    examDate: profile.examDate,
  });

  // Focus timer (Pomodoro)
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusSubject, setFocusSubject] = useState('General');
  const [focusLoggedNotice, setFocusLoggedNotice] = useState('');

  useEffect(() => {
    setSettingsForm({
      displayName: profile.displayName,
      preferredLanguage: profile.preferredLanguage,
      dailyGoalMinutes: profile.dailyGoalMinutes,
      examName: profile.examName,
      examDate: profile.examDate,
    });
  }, [profile]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          onLogSession(focusSubject, 25, 'focus').then(() => {
            setFocusLoggedNotice('Logged 25 min focus session.');
            setTimeout(() => setFocusLoggedNotice(''), 4000);
          });
          return 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, focusSubject, onLogSession]);

  const metrics = useMemo(() => {
    const todayMinutes = sessions
      .filter((s) => s.date === today)
      .reduce((sum, s) => sum + s.minutes, 0);
    const todayTasks = tasks.filter((t) => t.date === today);
    const completedToday = todayTasks.filter((t) => t.completed).length;
    const avgQuizScore =
      quizResults.length > 0
        ? Math.round(quizResults.reduce((acc, q) => acc + q.score, 0) / quizResults.length)
        : 0;
    const streak = calculateStreak(sessions);

    // Last 7 days study minutes
    const weeklyData = Array.from({ length: 7 }, (_, i) => {
      const dateStr = getPastDateString(6 - i);
      const mins = sessions
        .filter((s) => s.date === dateStr)
        .reduce((acc, s) => acc + s.minutes, 0);
      const d = new Date(`${dateStr}T00:00:00`);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
      return { day: label, minutes: mins };
    });

    // Recent quiz accuracy trend
    const quizTrend = [...quizResults]
      .slice(0, 8)
      .reverse()
      .map((q, idx) => ({
        name: `Q${idx + 1}`,
        score: q.score,
        topic: q.topic,
      }));

    // Subject mastery (by quiz avg or study time)
    const subjectMap = new Map<string, { totalScore: number; quizCount: number; minutes: number }>();
    for (const q of quizResults) {
      const curr = subjectMap.get(q.subject) ?? { totalScore: 0, quizCount: 0, minutes: 0 };
      curr.totalScore += q.score;
      curr.quizCount += 1;
      subjectMap.set(q.subject, curr);
    }
    for (const s of sessions) {
      const curr = subjectMap.get(s.subject) ?? { totalScore: 0, quizCount: 0, minutes: 0 };
      curr.minutes += s.minutes;
      subjectMap.set(s.subject, curr);
    }
    const subjects = Array.from(subjectMap.entries())
      .map(([name, val]) => ({
        name,
        avgScore: val.quizCount > 0 ? Math.round(val.totalScore / val.quizCount) : null,
        quizCount: val.quizCount,
        minutes: val.minutes,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);

    // Days to exam
    let daysToExam: number | null = null;
    if (profile.examDate && /^\d{4}-\d{2}-\d{2}$/.test(profile.examDate)) {
      const target = new Date(`${profile.examDate}T00:00:00`).getTime();
      const now = new Date(`${today}T00:00:00`).getTime();
      daysToExam = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
    }

    return {
      todayMinutes,
      todayTasks,
      completedToday,
      avgQuizScore,
      streak,
      weeklyData,
      quizTrend,
      subjects,
      daysToExam,
    };
  }, [sessions, tasks, quizResults, today, profile.examDate]);

  const goalPct = Math.min(100, Math.round((metrics.todayMinutes / Math.max(15, profile.dailyGoalMinutes)) * 100));
  const timerMins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
  const timerSecs = String(timerSeconds % 60).padStart(2, '0');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onSaveProfile(settingsForm);
      setShowSettings(false);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
            {metrics.daysToExam !== null && metrics.daysToExam >= 0 && (
              <>
                <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                <span className="text-blue-700 font-medium tabular-nums">
                  {metrics.daysToExam} {metrics.daysToExam === 1 ? 'day' : 'days'} to {profile.examName || 'Exam'}
                </span>
              </>
            )}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Welcome back, {profile.displayName}
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-[#d0d5dd] rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            Study Goals
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
          >
            Ask Tutor
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Study Goal Settings */}
      {showSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-[#e4e7ec] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Display Name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={settingsForm.displayName}
              onChange={(e) => setSettingsForm({ ...settingsForm, displayName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Default Language</label>
            <select
              value={settingsForm.preferredLanguage}
              onChange={(e) => setSettingsForm({ ...settingsForm, preferredLanguage: e.target.value as StudyLanguage })}
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
            >
              {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Daily Goal (min)</label>
            <input
              type="number"
              min={15}
              max={720}
              value={settingsForm.dailyGoalMinutes}
              onChange={(e) => setSettingsForm({ ...settingsForm, dailyGoalMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Exam Name</label>
            <input
              type="text"
              maxLength={100}
              value={settingsForm.examName}
              onChange={(e) => setSettingsForm({ ...settingsForm, examName: e.target.value })}
              placeholder="Board Exams"
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Exam Date</label>
              <input
                type="date"
                value={settingsForm.examDate}
                onChange={(e) => setSettingsForm({ ...settingsForm, examDate: e.target.value })}
                className="w-full px-2.5 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* KPI Strip — Single elevation, clean typographic hierarchy */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Study Streak</span>
            <Flame className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {metrics.streak} {metrics.streak === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Keep going daily</p>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Today&apos;s Goal</span>
            <Target className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {metrics.todayMinutes} / {profile.dailyGoalMinutes}m
          </p>
          <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-blue-600 transition-all" style={{ width: `${goalPct}%` }} />
          </div>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quiz Accuracy</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {quizResults.length > 0 ? `${metrics.avgQuizScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {quizResults.length} {quizResults.length === 1 ? 'quiz' : 'quizzes'} completed
          </p>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tasks &amp; Notes</span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {metrics.completedToday}/{metrics.todayTasks.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Tasks today · {notes.length} saved notes
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Weekly Study Minutes</h2>
              <p className="text-xs text-slate-500">Last 7 days across all study tools</p>
            </div>
            <button
              type="button"
              onClick={() => onLogSession('General', 15, 'focus')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log 15m
            </button>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.weeklyData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e4e7ec', fontSize: '12px' }}
                  formatter={(value: unknown) => [`${String(value)} min`, 'Studied']}
                />
                <Bar dataKey="minutes" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#e4e7ec] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Quiz Score Trend</h2>
              <p className="text-xs text-slate-500">Recent practice accuracy (%)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('quiz')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              New Quiz
            </button>
          </div>
          {metrics.quizTrend.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-slate-700">No quiz attempts yet</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Generate a chapter quiz to start tracking your accuracy and weak areas.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Take First Quiz
              </button>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={metrics.quizTrend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: '8px', border: '1px solid #e4e7ec', fontSize: '12px' }}
                    formatter={(value: unknown) => [`${String(value)}%`, 'Score']}
                  />
                  <Line type="monotone" dataKey="score" stroke="#059669" strokeWidth={2.5} dot={{ r: 4, fill: '#059669' }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Today's Timetable, Subject Performance, and Focus Timer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Today&apos;s Timetable</h2>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Open Planner
            </button>
          </div>
          {metrics.todayTasks.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-slate-600">No tasks scheduled for today.</p>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="mt-3 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                Plan Today
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#f1f5f9]">
              {metrics.todayTasks
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .slice(0, 5)
                .map((task) => (
                  <label
                    key={task.id}
                    className="flex items-start gap-3 py-3 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={(e) => onToggleTask(task.id, e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 accent-blue-600"
                    />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${task.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {task.startTime} · {task.durationMinutes} min · {task.subject}
                      </p>
                    </div>
                  </label>
                ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-[#e4e7ec] rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">Subject Progress</h2>
          {metrics.subjects.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Study minutes and quiz scores will appear here grouped by subject.
            </p>
          ) : (
            <div className="space-y-4">
              {metrics.subjects.map((sub) => {
                const statusLabel =
                  sub.avgScore === null
                    ? `${sub.minutes}m studied`
                    : sub.avgScore >= 75
                    ? `Strong · ${sub.avgScore}%`
                    : sub.avgScore >= 50
                    ? `Improving · ${sub.avgScore}%`
                    : `Needs review · ${sub.avgScore}%`;
                const barWidth = sub.avgScore !== null ? sub.avgScore : Math.min(100, Math.round((sub.minutes / 120) * 100));
                const barColor =
                  sub.avgScore === null
                    ? 'bg-blue-600'
                    : sub.avgScore >= 75
                    ? 'bg-emerald-600'
                    : sub.avgScore >= 50
                    ? 'bg-amber-500'
                    : 'bg-rose-600';

                return (
                  <div key={sub.name}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-900">{sub.name}</span>
                      <span className="text-slate-600 tabular-nums">{statusLabel}</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${barWidth}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white border border-[#e4e7ec] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Focus Timer</h2>
            <p className="text-xs text-slate-500 mt-0.5">25-minute deep study sprint</p>
            <div className="mt-5 text-center py-3 bg-[#f6f7f9] rounded-lg">
              <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {timerMins}:{timerSecs}
              </span>
            </div>
            <div className="mt-3">
              <select
                value={focusSubject}
                onChange={(e) => setFocusSubject(e.target.value)}
                aria-label="Focus subject"
                className="w-full px-3 py-1.5 text-xs border border-[#d0d5dd] rounded-lg bg-white text-slate-700"
              >
                {['General', 'Maths', 'Physics', 'Chemistry', 'Biology', 'English', 'Hindi', 'Social Studies', 'Computer Science'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {timerRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(25 * 60);
                }}
                aria-label="Reset timer"
                className="p-2 text-slate-600 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            {focusLoggedNotice && (
              <p className="mt-2 text-xs text-emerald-700 text-center">{focusLoggedNotice}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
