/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  Calculator,
  NotebookPen,
  Calendar,
  BrainCircuit,
  Mic,
  LogOut,
  ArrowLeft,
  MoreVertical,
  Smartphone,
  Monitor,
  BookOpen,
  Sigma,
  ShieldCheck,
} from 'lucide-react';
import { auth, signOutUser } from './lib/firebase';
import {
  createSmartNote,
  createStudyTask,
  deleteChatMessage,
  deleteSmartNote,
  deleteStudyTask,
  getOrCreateProfile,
  listChatMessages,
  listQuizResults,
  listSmartNotes,
  listStudySessions,
  listStudyTasks,
  logStudySession,
  recordQuizResult,
  saveChatMessage,
  toggleStudyTask,
  updateProfileSettings,
  updateSmartNote,
} from './lib/studyStore';
import type {
  ActivityType,
  ChatMessage,
  Flashcard,
  NoteSource,
  QuizDifficulty,
  QuizResult,
  SmartNote,
  StudyLanguage,
  StudySession,
  StudyTask,
  TaskPriority,
  UserProfile,
  WorkspaceTab,
} from './types/study';
import { getTodayDateString } from './types/study';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { OverviewDashboard } from './components/OverviewDashboard';
import { AiChatView } from './components/AiChatView';
import { PdfReaderView } from './components/PdfReaderView';
import { HomeworkSolverView } from './components/HomeworkSolverView';
import { SmartNotesView } from './components/SmartNotesView';
import { StudyPlannerView } from './components/StudyPlannerView';
import { QuizGeneratorView } from './components/QuizGeneratorView';
import { VoiceAssistantView } from './components/VoiceAssistantView';
import { NcertLibraryView } from './components/NcertLibraryView';
import { FormulaSheetView } from './components/FormulaSheetView';
import { SecurityCenterView } from './components/SecurityCenterView';
import { AppLockGate } from './components/AppLockGate';
import { AndroidBottomSheet } from './components/AndroidBottomSheet';
import type { NavItemDef } from './components/AndroidBottomSheet';
import { AndroidBottomNav } from './components/AndroidBottomNav';
import {
  DEFAULT_PROTECTION_CONFIG,
  loadProtectionConfig,
  resetProtectionConfig,
  saveProtectionConfig,
} from './lib/deviceProtection';
import type { AndroidProtectionConfig } from './lib/deviceProtection';

const NAV_ITEMS: NavItemDef[] = [
  { id: 'overview', label: 'Progress', shortLabel: 'Home', description: 'Streaks, goals, charts & focus timer', icon: LayoutDashboard },
  { id: 'ncert', label: 'NCERT Books (1–12)', shortLabel: 'NCERT', description: 'All classes, books & easy explanations', icon: BookOpen },
  { id: 'formulas', label: 'Formula Sheets', shortLabel: 'Formulas', description: 'Quick PCM exam revision sheets', icon: Sigma },
  { id: 'chat', label: 'AI Chat', shortLabel: 'Chat', description: 'Hindi, Hinglish & English tutor', icon: MessageSquare },
  { id: 'notes', label: 'Smart Notes', shortLabel: 'Notes', description: 'Structured notes & flip flashcards', icon: NotebookPen },
  { id: 'pdf', label: 'PDF Reader', shortLabel: 'PDF', description: 'Upload PDFs & ask grounded Q&A', icon: FileText },
  { id: 'homework', label: 'Homework Solver', shortLabel: 'Solver', description: 'Step-by-step text & photo solver', icon: Calculator },
  { id: 'planner', label: 'Study Planner', shortLabel: 'Planner', description: 'Timetable, generator & reminders', icon: Calendar },
  { id: 'quiz', label: 'Quiz Generator', shortLabel: 'Quiz', description: 'Practice MCQs & track accuracy', icon: BrainCircuit },
  { id: 'voice', label: 'Voice Assistant', shortLabel: 'Voice', description: 'Speak doubts & hear spoken answers', icon: Mic },
  { id: 'security', label: 'Protection', shortLabel: 'Security', description: 'API protection, App Lock & privacy shield', icon: ShieldCheck },
];

const PRIMARY_MOBILE_IDS: WorkspaceTab[] = ['overview', 'ncert', 'chat', 'notes'];
const PRIMARY_MOBILE_ITEMS = PRIMARY_MOBILE_IDS.map((id) => NAV_ITEMS.find((n) => n.id === id)!);

function VidyaDeskApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    const q = new URLSearchParams(window.location.search).get('tab');
    return NAV_ITEMS.some((n) => n.id === q) ? (q as WorkspaceTab) : 'overview';
  });
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [androidPreview, setAndroidPreview] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notes, setNotes] = useState<SmartNote[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [quizResults, setQuizResults] = useState<QuizResult[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [quizSeed, setQuizSeed] = useState<{ topic: string; sourceText: string } | null>(null);
  const [reminderBanner, setReminderBanner] = useState<string>('');
  const notifiedTaskIds = useRef<Set<string>>(new Set());

  // Android App Lock & Privacy Shield state
  const [protectionConfig, setProtectionConfig] = useState<AndroidProtectionConfig>(
    DEFAULT_PROTECTION_CONFIG
  );
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [isAppBackgrounded, setIsAppBackgrounded] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const cfg = loadProtectionConfig(firebaseUser.uid);
        setProtectionConfig(cfg);
        setIsAppLocked(cfg.pinEnabled);
      } else {
        setProtectionConfig(DEFAULT_PROTECTION_CONFIG);
        setIsAppLocked(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const handleUpdateProtection = useCallback(
    (next: AndroidProtectionConfig) => {
      setProtectionConfig(next);
      if (user) saveProtectionConfig(user.uid, next);
    },
    [user]
  );

  // Privacy Shield + Background App Lock (Android Recents / tab switching)
  useEffect(() => {
    if (!user) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (protectionConfig.privacyShield) setIsAppBackgrounded(true);
        if (protectionConfig.pinEnabled && protectionConfig.lockOnBackground) {
          setIsAppLocked(true);
        }
      } else {
        setIsAppBackgrounded(false);
        lastActivityRef.current = Date.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [user, protectionConfig.privacyShield, protectionConfig.pinEnabled, protectionConfig.lockOnBackground]);

  // Idle Auto-Lock Timer
  useEffect(() => {
    if (!user || !protectionConfig.pinEnabled || protectionConfig.autoLockMinutes === 0 || isAppLocked) {
      return;
    }
    const resetActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetActivity, { passive: true }));

    const timeoutMs = protectionConfig.autoLockMinutes * 60_000;
    const id = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        setIsAppLocked(true);
      }
    }, 10_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetActivity));
      window.clearInterval(id);
    };
  }, [user, protectionConfig.pinEnabled, protectionConfig.autoLockMinutes, isAppLocked]);

  // Optional copy & context-menu deterrence on mobile/shared screens
  useEffect(() => {
    if (!protectionConfig.copyProtect) return;
    const blockContext = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
    };
    document.addEventListener('contextmenu', blockContext);
    return () => document.removeEventListener('contextmenu', blockContext);
  }, [protectionConfig.copyProtect]);

  const hydrateWorkspace = useCallback(async (u: User) => {
    setLoadingData(true);
    try {
      const [prof, noteList, taskList, quizList, sessionList, msgList] = await Promise.all([
        getOrCreateProfile(u),
        listSmartNotes(u.uid),
        listStudyTasks(u.uid),
        listQuizResults(u.uid),
        listStudySessions(u.uid),
        listChatMessages(u.uid),
      ]);
      setProfile(prof);
      setNotes(noteList);
      setTasks(taskList);
      setQuizResults(quizList);
      setSessions(sessionList);
      setChatMessages(msgList);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      hydrateWorkspace(user);
    } else if (authReady && !user) {
      setProfile(null);
      setNotes([]);
      setTasks([]);
      setQuizResults([]);
      setSessions([]);
      setChatMessages([]);
    }
  }, [authReady, user, hydrateWorkspace]);

  // Check Study Planner reminders every 30s while app is open
  useEffect(() => {
    if (!tasks.length) return;
    const check = () => {
      const today = getTodayDateString();
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      for (const task of tasks) {
        if (
          task.reminderEnabled &&
          !task.completed &&
          task.date === today &&
          task.startTime === hhmm &&
          !notifiedTaskIds.current.has(task.id)
        ) {
          notifiedTaskIds.current.add(task.id);
          const msg = `Study reminder: ${task.title} (${task.subject})`;
          setReminderBanner(msg);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('VidyaDesk Reminder', { body: msg });
          }
        }
      }
    };
    check();
    const id = window.setInterval(check, 30000);
    return () => window.clearInterval(id);
  }, [tasks]);

  // Handlers
  const handleSaveProfile = useCallback(
    async (updates: {
      displayName: string;
      preferredLanguage: StudyLanguage;
      dailyGoalMinutes: number;
      examName: string;
      examDate: string;
    }) => {
      if (!user) return;
      await updateProfileSettings(user, updates);
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    },
    [user]
  );

  const handleLogStudy = useCallback(
    async (subject: string, minutes: number, activityType: ActivityType = 'focus') => {
      if (!user) return;
      const id = await logStudySession(user.uid, { subject, minutes, activityType });
      setSessions((prev) => [
        {
          id,
          ownerId: user.uid,
          date: getTodayDateString(),
          subject,
          activityType,
          minutes,
        },
        ...prev,
      ]);
    },
    [user]
  );

  const handleAddChatMessage = useCallback(
    async (role: 'user' | 'assistant', text: string, language: StudyLanguage, subject: string) => {
      if (!user) return;
      const id = await saveChatMessage(user.uid, { role, text, language, subject });
      setChatMessages((prev) => [
        ...prev,
        { id, ownerId: user.uid, role, text, language, subject },
      ]);
    },
    [user]
  );

  const handleClearChat = useCallback(async () => {
    if (!user) return;
    const copy = [...chatMessages];
    setChatMessages([]);
    await Promise.all(copy.map((m) => deleteChatMessage(user.uid, m.id)));
  }, [user, chatMessages]);

  const handleCreateNote = useCallback(
    async (input: {
      title: string;
      subject: string;
      chapter?: string;
      summary?: string;
      content: string;
      tags?: string[];
      flashcards?: Flashcard[];
      source: NoteSource;
    }): Promise<string> => {
      if (!user) return '';
      const id = await createSmartNote(user.uid, input);
      const next: SmartNote = {
        id,
        ownerId: user.uid,
        title: input.title,
        subject: input.subject,
        chapter: input.chapter ?? '',
        summary: input.summary ?? '',
        content: input.content,
        tags: input.tags ?? [],
        flashcards: input.flashcards ?? [],
        source: input.source,
      };
      setNotes((prev) => [next, ...prev]);
      return id;
    },
    [user]
  );

  const handleQuickSaveNote = useCallback(
    async (title: string, subject: string, content: string, source: NoteSource) => {
      await handleCreateNote({ title, subject, content, source, tags: [source] });
    },
    [handleCreateNote]
  );

  const handleUpdateNote = useCallback(
    async (
      noteId: string,
      input: {
        title: string;
        subject: string;
        chapter: string;
        summary: string;
        content: string;
        tags: string[];
        flashcards: Flashcard[];
        source: NoteSource;
      }
    ) => {
      if (!user) return;
      await updateSmartNote(user.uid, noteId, input);
      setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, ...input } : n)));
    },
    [user]
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      if (!user) return;
      await deleteSmartNote(user.uid, noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    },
    [user]
  );

  const handleCreateTask = useCallback(
    async (input: {
      title: string;
      subject: string;
      date: string;
      startTime: string;
      durationMinutes: number;
      priority: TaskPriority;
      reminderEnabled: boolean;
      notes?: string;
    }): Promise<string> => {
      if (!user) return '';
      const id = await createStudyTask(user.uid, input);
      const next: StudyTask = {
        id,
        ownerId: user.uid,
        title: input.title,
        subject: input.subject,
        date: input.date,
        startTime: input.startTime,
        durationMinutes: input.durationMinutes,
        priority: input.priority,
        completed: false,
        reminderEnabled: input.reminderEnabled,
        notes: input.notes ?? '',
      };
      setTasks((prev) => [...prev, next]);
      return id;
    },
    [user]
  );

  const handleToggleTask = useCallback(
    async (taskId: string, completed: boolean) => {
      if (!user) return;
      await toggleStudyTask(user.uid, taskId, completed);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, completed } : t)));
    },
    [user]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      if (!user) return;
      await deleteStudyTask(user.uid, taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    },
    [user]
  );

  const handleRecordQuizResult = useCallback(
    async (input: {
      topic: string;
      subject: string;
      difficulty: QuizDifficulty;
      language: StudyLanguage;
      score: number;
      totalQuestions: number;
      correctCount: number;
      weakTopics: string[];
    }) => {
      if (!user) return;
      const id = await recordQuizResult(user.uid, input);
      setQuizResults((prev) => [{ id, ownerId: user.uid, ...input }, ...prev]);
    },
    [user]
  );

  const handleStartQuizFromContent = useCallback((topic: string, sourceText: string) => {
    setQuizSeed({ topic, sourceText });
    setActiveTab('quiz');
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center">
        <p className="text-sm font-medium text-slate-600">Loading VidyaDesk...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding />;
  }

  const defaultLang: StudyLanguage = profile?.preferredLanguage ?? 'hinglish';
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const isMoreTabActive = !PRIMARY_MOBILE_IDS.includes(activeTab);

  const renderWorkspaceContent = () => (
    <>
      {reminderBanner && (
        <div className="mb-5 bg-blue-600 text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
          <p className="text-sm font-medium">{reminderBanner}</p>
          <button
            type="button"
            onClick={() => setReminderBanner('')}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loadingData && !profile ? (
        <div className="space-y-4 py-8">
          <div className="h-8 w-56 bg-slate-200 rounded-lg animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-28 bg-white border border-[#e4e7ec] rounded-2xl animate-pulse" />
            ))}
          </div>
          <div className="h-72 bg-white border border-[#e4e7ec] rounded-2xl animate-pulse" />
        </div>
      ) : (
        <>
          {activeTab === 'overview' && profile && (
            <OverviewDashboard
              profile={profile}
              tasks={tasks}
              notes={notes}
              quizResults={quizResults}
              sessions={sessions}
              onNavigate={setActiveTab}
              onToggleTask={handleToggleTask}
              onLogSession={handleLogStudy}
              onSaveProfile={handleSaveProfile}
            />
          )}
          {activeTab === 'ncert' && (
            <NcertLibraryView
              defaultLanguage={defaultLang}
              onSaveFullNote={handleCreateNote}
              onStartQuizFromChapter={handleStartQuizFromContent}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'formulas' && (
            <FormulaSheetView
              defaultLanguage={defaultLang}
              savedNotes={notes}
              onSaveFullNote={handleCreateNote}
              onOpenSavedNote={() => setActiveTab('notes')}
              onStartQuizFromSheet={handleStartQuizFromContent}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'chat' && (
            <AiChatView
              messages={chatMessages}
              defaultLanguage={defaultLang}
              onAddMessage={handleAddChatMessage}
              onClearMessages={handleClearChat}
              onSaveToNotes={handleQuickSaveNote}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'pdf' && (
            <PdfReaderView
              defaultLanguage={defaultLang}
              onSaveToNotes={handleQuickSaveNote}
              onStartQuizFromText={handleStartQuizFromContent}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'homework' && (
            <HomeworkSolverView
              defaultLanguage={defaultLang}
              onSaveToNotes={handleQuickSaveNote}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'notes' && (
            <SmartNotesView
              notes={notes}
              defaultLanguage={defaultLang}
              onCreateNote={handleCreateNote}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              onStartQuizFromNote={handleStartQuizFromContent}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'planner' && profile && (
            <StudyPlannerView
              profile={profile}
              tasks={tasks}
              defaultLanguage={defaultLang}
              onCreateTask={handleCreateTask}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
            />
          )}
          {activeTab === 'quiz' && (
            <QuizGeneratorView
              quizResults={quizResults}
              defaultLanguage={defaultLang}
              seedContext={quizSeed}
              onClearSeed={() => setQuizSeed(null)}
              onRecordResult={handleRecordQuizResult}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'voice' && (
            <VoiceAssistantView
              defaultLanguage={defaultLang}
              onSaveToNotes={handleQuickSaveNote}
              onLogStudy={handleLogStudy}
            />
          )}
          {activeTab === 'security' && (
            <SecurityCenterView
              userId={user.uid}
              userEmail={user.email || ''}
              config={protectionConfig}
              onUpdateConfig={handleUpdateProtection}
              onLockNow={() => setIsAppLocked(true)}
              onSignOut={signOutUser}
            />
          )}
        </>
      )}
    </>
  );

  // Interactive Android Material 3 Preview shell on desktop (genuine 412px viewport)
  if (androidPreview) {
    const previewUrl = `${window.location.pathname}?android=1&tab=${encodeURIComponent(activeTab)}`;
    return (
      <div className="min-h-screen bg-[#e9edf3] flex flex-col items-center justify-center p-4 gap-3">
        <div className="flex items-center justify-between w-full max-w-[424px] px-1">
          <span className="font-display text-sm font-bold text-slate-800">
            VidyaDesk · Android UI Preview
          </span>
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              setAndroidPreview(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-full hover:bg-slate-50 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            Back to Desktop
          </button>
        </div>

        <div className="relative w-full max-w-[412px] h-[min(820px,calc(100vh-5rem))] bg-white rounded-[2.25rem] border-[6px] border-slate-900 shadow-2xl overflow-hidden flex flex-col">
          <iframe
            src={previewUrl}
            title="VidyaDesk Android UI"
            className="flex-1 w-full h-full border-0 bg-[#f6f7f9]"
          />
        </div>
      </div>
    );
  }

  // Render Android App Lock Gate when locked
  if (protectionConfig.pinEnabled && isAppLocked) {
    return (
      <AppLockGate
        userName={profile?.displayName || user.displayName || 'Student'}
        config={protectionConfig}
        onUnlock={() => {
          lastActivityRef.current = Date.now();
          setIsAppLocked(false);
          if (protectionConfig.failedAttempts > 0 || protectionConfig.lockoutUntil > 0) {
            handleUpdateProtection({
              ...protectionConfig,
              failedAttempts: 0,
              lockoutUntil: 0,
            });
          }
        }}
        onFailedAttempt={(failedAttempts, lockoutUntil) => {
          handleUpdateProtection({
            ...protectionConfig,
            failedAttempts,
            lockoutUntil,
          });
        }}
        onSignOutAndReset={() => {
          resetProtectionConfig(user.uid);
          setProtectionConfig(DEFAULT_PROTECTION_CONFIG);
          setIsAppLocked(false);
          void signOutUser();
        }}
      />
    );
  }

  return (
    <div
      className={`min-h-screen bg-[#f6f7f9] text-slate-900 flex ${
        protectionConfig.copyProtect ? 'select-none' : ''
      }`}
    >
      {/* Android Privacy Shield veil when app is backgrounded */}
      {protectionConfig.privacyShield && isAppBackgrounded && (
        <div
          className="fixed inset-0 z-50 bg-[#f6f7f9]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center"
          aria-hidden="true"
        >
          <ShieldCheck className="w-10 h-10 text-blue-700 mb-3" />
          <p className="font-display text-lg font-bold text-slate-900">VidyaDesk Protected</p>
          <p className="text-xs text-slate-500 mt-1">Content hidden while in background</p>
        </div>
      )}
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-[#e4e7ec]">
        <div className="h-16 px-5 flex items-center border-b border-[#e4e7ec]">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            VidyaDesk
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Study tools">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" strokeWidth={1.75} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#e4e7ec] space-y-2.5">
          <button
            type="button"
            onClick={() => setAndroidPreview(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            Android UI View
          </button>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                {profile?.displayName || user.displayName || 'Student'}
              </p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={signOutUser}
              title="Sign out"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Native Android Material 3 Top App Bar (Mobile < lg) */}
      <header className="no-print lg:hidden fixed top-0 inset-x-0 z-30 h-13 pt-safe bg-[#f8fafc]/95 backdrop-blur-md border-b border-[#e4e7ec] px-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          {activeTab !== 'overview' ? (
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              aria-label="Back to Home"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 active:bg-slate-200/70 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <span className="w-2.5 shrink-0" />
          )}
          <span className="font-display text-base font-bold text-slate-900 truncate">
            {activeTab === 'overview' ? 'VidyaDesk' : activeNav.label}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMoreSheetOpen(true)}
          aria-label="All study tools"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 active:bg-slate-200/70 cursor-pointer shrink-0"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-60 pt-14 pb-20 lg:pt-0 lg:pb-0 print:pl-0 print:pt-0 print:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 print:max-w-none print:p-0">
          {renderWorkspaceContent()}
        </div>
      </main>

      {/* Native Android Material 3 Bottom Navigation Bar (Mobile < lg) */}
      <div className="no-print">
        <AndroidBottomNav
          primaryItems={PRIMARY_MOBILE_ITEMS}
          activeTab={activeTab}
          moreActive={isMoreTabActive}
          onSelect={setActiveTab}
          onOpenMore={() => setMoreSheetOpen(true)}
        />
      </div>

      {/* Native Android Material 3 Bottom Sheet (Mobile < lg) */}
      <AndroidBottomSheet
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        items={NAV_ITEMS}
        activeTab={activeTab}
        onSelect={setActiveTab}
        userName={profile?.displayName || user.displayName || 'Student'}
        userEmail={user.email}
        onSignOut={signOutUser}
        pinLockEnabled={protectionConfig.pinEnabled}
        onLockNow={() => setIsAppLocked(true)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VidyaDeskApp />
    </ErrorBoundary>
  );
}
