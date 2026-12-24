export type StudyLanguage = 'english' | 'hinglish' | 'hindi';

export type WorkspaceTab =
  | 'overview'
  | 'ncert'
  | 'formulas'
  | 'chat'
  | 'pdf'
  | 'homework'
  | 'notes'
  | 'planner'
  | 'quiz'
  | 'voice'
  | 'security';

export type NoteSource = 'manual' | 'chat' | 'pdf' | 'homework' | 'voice' | 'organized';
export type TaskPriority = 'low' | 'medium' | 'high';
export type QuizDifficulty = 'easy' | 'medium' | 'hard';
export type QuizQuestionType = 'mcq' | 'true_false' | 'short_answer';
export type ActivityType = 'chat' | 'pdf' | 'homework' | 'notes' | 'planner' | 'quiz' | 'voice' | 'focus';

export interface Flashcard {
  q: string;
  a: string;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  preferredLanguage: StudyLanguage;
  dailyGoalMinutes: number;
  examName: string;
  examDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SmartNote {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  chapter: string;
  summary: string;
  content: string;
  tags: string[];
  flashcards: Flashcard[];
  source: NoteSource;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface StudyTask {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMinutes: number;
  priority: TaskPriority;
  completed: boolean;
  reminderEnabled: boolean;
  notes: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface QuizResult {
  id: string;
  ownerId: string;
  topic: string;
  subject: string;
  difficulty: QuizDifficulty;
  language: StudyLanguage;
  score: number;
  totalQuestions: number;
  correctCount: number;
  weakTopics: string[];
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface StudySession {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  subject: string;
  activityType: ActivityType;
  minutes: number;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  language: StudyLanguage;
  subject: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface HomeworkSolution {
  detectedProblem: string;
  conceptUsed: string;
  steps: Array<{
    title: string;
    work: string;
    whyItWorks: string;
  }>;
  finalAnswer: string;
  commonMistake: string;
  practiceQuestion: string;
}

export interface GeneratedQuizQuestion {
  id: string;
  type: QuizQuestionType;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  subtopic: string;
}

export interface GeneratedQuiz {
  title: string;
  subject: string;
  questions: GeneratedQuizQuestion[];
}

export const SUBJECT_OPTIONS = [
  'Maths',
  'Physics',
  'Chemistry',
  'Biology',
  'English',
  'Hindi',
  'Social Studies',
  'Computer Science',
  'General',
];

export const LANGUAGE_LABELS: Record<StudyLanguage, string> = {
  hinglish: 'Hinglish',
  hindi: 'Hindi',
  english: 'English',
};

export function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPastDateString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
