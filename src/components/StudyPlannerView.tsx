import { useState, useMemo } from 'react';
import { Plus, Trash2, Bell, BellOff, Wand2, Loader2 } from 'lucide-react';
import type { StudyLanguage, StudyTask, TaskPriority, UserProfile } from '../types/study';
import { getTodayDateString, LANGUAGE_LABELS, SUBJECT_OPTIONS } from '../types/study';
import { generateStudyPlan } from '../lib/studyApi';

interface StudyPlannerViewProps {
  profile: UserProfile;
  tasks: StudyTask[];
  defaultLanguage: StudyLanguage;
  onCreateTask: (input: {
    title: string;
    subject: string;
    date: string;
    startTime: string;
    durationMinutes: number;
    priority: TaskPriority;
    reminderEnabled: boolean;
    notes?: string;
  }) => Promise<string>;
  onToggleTask: (taskId: string, completed: boolean) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export function StudyPlannerView({
  profile,
  tasks,
  defaultLanguage,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
}: StudyPlannerViewProps) {
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Maths');
  const [startTime, setStartTime] = useState('17:00');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [notes, setNotes] = useState('');
  const [adding, setAdding] = useState(false);

  // Auto-generate timetable state
  const [showGenerator, setShowGenerator] = useState(false);
  const [genSubjects, setGenSubjects] = useState('Maths, Physics, English');
  const [genHours, setGenHours] = useState(3);
  const [genStart, setGenStart] = useState('17:00');
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [generating, setGenerating] = useState(false);
  const [strategyTip, setStrategyTip] = useState('');
  const [error, setError] = useState('');

  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [tasks, selectedDate]
  );

  const completedCount = dayTasks.filter((t) => t.completed).length;
  const totalMinutes = dayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);

  const requestReminders = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    setError('');
    try {
      await onCreateTask({
        title: title.trim(),
        subject,
        date: selectedDate,
        startTime,
        durationMinutes,
        priority,
        reminderEnabled,
        notes: notes.trim(),
      });
      setTitle('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add task.');
    } finally {
      setAdding(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setGenerating(true);
    try {
      const result = await generateStudyPlan({
        examName: profile.examName || 'Upcoming Exams',
        examDate: profile.examDate || '',
        subjects: genSubjects.split(',').map((s) => s.trim()).filter(Boolean),
        dailyHours: genHours,
        targetDate: selectedDate,
        startTime: genStart,
        language,
      });
      setStrategyTip(result.strategy);
      for (const block of result.blocks) {
        await onCreateTask({
          title: block.title,
          subject: block.subject,
          date: block.date,
          startTime: block.startTime,
          durationMinutes: block.durationMinutes,
          priority: block.priority,
          reminderEnabled: true,
          notes: block.notes,
        });
      }
      setShowGenerator(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build timetable.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Study Planner</h1>
          <p className="mt-1 text-sm text-slate-600">
            Schedule focused study blocks and enable reminders for your daily timetable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {typeof Notification !== 'undefined' && notifPermission !== 'granted' && (
            <button
              type="button"
              onClick={requestReminders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              Enable Alerts
            </button>
          )}
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Timetable date"
            className="px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white tabular-nums"
          />
          <button
            type="button"
            onClick={() => setShowGenerator((s) => !s)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            Generate Timetable
          </button>
        </div>
      </div>

      {showGenerator && (
        <form
          onSubmit={handleGenerate}
          className="bg-white border border-[#e4e7ec] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
        >
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Subjects (comma-separated)</label>
            <input
              required
              value={genSubjects}
              onChange={(e) => setGenSubjects(e.target.value)}
              placeholder="Maths, Science, English"
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Free Hours</label>
            <input
              type="number"
              min={1}
              max={10}
              value={genHours}
              onChange={(e) => setGenHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Start Time</label>
            <input
              type="time"
              value={genStart}
              onChange={(e) => setGenStart(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg tabular-nums"
            />
          </div>
          <div className="flex items-end gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as StudyLanguage)}
              className="flex-1 px-2.5 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
            >
              {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
                <option key={lang} value={lang}>{LANGUAGE_LABELS[lang]}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {generating && <Loader2 className="w-4 h-4 animate-spin" />}
              Build
            </button>
          </div>
        </form>
      )}

      {strategyTip && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-900">
          {strategyTip}
        </div>
      )}

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">{error}</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Timetable List */}
        <div className="lg:col-span-8 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e4e7ec] flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 tabular-nums">
              Schedule for {selectedDate}
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {completedCount}/{dayTasks.length} done · {totalMinutes} min planned
            </p>
          </div>

          {dayTasks.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-700">No study blocks scheduled yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Add a task on the right or click &ldquo;Generate Timetable&rdquo; to auto-build today&apos;s plan.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#f1f5f9]">
              {dayTasks.map((task) => {
                const priorityColor =
                  task.priority === 'high'
                    ? 'text-rose-700'
                    : task.priority === 'medium'
                    ? 'text-amber-700'
                    : 'text-slate-500';
                return (
                  <div
                    key={task.id}
                    className="px-5 py-4 flex items-start gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="w-16 shrink-0 font-mono text-sm font-medium text-slate-700 tabular-nums pt-0.5">
                      {task.startTime}
                    </div>
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={(e) => onToggleTask(task.id, e.target.checked)}
                      className="mt-1 w-4 h-4 rounded accent-blue-600 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-semibold ${task.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {task.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span>{task.subject}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="tabular-nums">{task.durationMinutes} min</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className={priorityColor}>
                          {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority
                        </span>
                      </p>
                      {task.notes && (
                        <p className="mt-1 text-xs text-slate-600">{task.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        title={task.reminderEnabled ? 'Reminder enabled' : 'No reminder'}
                        className="text-slate-400"
                      >
                        {task.reminderEnabled ? <Bell className="w-3.5 h-3.5 text-blue-600" /> : <BellOff className="w-3.5 h-3.5" />}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        title="Delete task"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add Task Form */}
        <form onSubmit={handleAddTask} className="lg:col-span-4 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Add Study Block</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Task Title</label>
            <input
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Revise Trigonometry identities"
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Duration (min)</label>
              <input
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pages or exercises to cover..."
              className="w-full px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg resize-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
              className="w-4 h-4 rounded accent-blue-600"
            />
            Notify me when this block starts
          </label>
          <button
            type="submit"
            disabled={adding}
            className="w-full py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {adding ? 'Adding...' : 'Add to Timetable'}
          </button>
        </form>
      </div>
    </div>
  );
}
