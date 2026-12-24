import type {
  GeneratedQuiz,
  HomeworkSolution,
  QuizDifficulty,
  QuizQuestionType,
  StudyLanguage,
  TaskPriority,
} from '../types/study';
import { auth } from './firebase';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken(forceRefresh);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function postJson<T>(url: string, body: Record<string, unknown>, retried = false): Promise<T> {
  const authHeaders = await getAuthHeader(retried);
  const response = await fetch(apiUrl(url), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(body),
  });
  if (response.status === 401 && !retried && auth.currentUser) {
    return postJson<T>(url, body, true);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return data as T;
}

export interface SecurityStatus {
  authenticated: boolean;
  email: string;
  emailVerified: boolean;
  authProjectConfigured: boolean;
  geminiKeyConfigured: boolean;
  originGuardActive: boolean;
  securityHeadersActive: boolean;
  ipFloodGuardActive: boolean;
  bodySanitizerActive: boolean;
  fileSignatureCheckActive: boolean;
  noStoreHeadersActive: boolean;
  concurrencyLimitPerUser: number;
  rateLimit: {
    standardPerMinute: number;
    heavyPerMinute: number;
    ipPerMinute: number;
    remaining: number;
    limit: number;
  };
}

export async function fetchSecurityStatus(): Promise<SecurityStatus> {
  const authHeaders = await getAuthHeader(false);
  const response = await fetch(apiUrl('/api/security/status'), {
    method: 'GET',
    headers: { ...authHeaders },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Status check failed (${response.status}).`;
    throw new Error(message);
  }
  return data as SecurityStatus;
}

export async function sendTutorChat(params: {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  language: StudyLanguage;
  subject: string;
}): Promise<string> {
  const data = await postJson<{ reply: string }>('/api/study/chat', params);
  return data.reply;
}

export async function askPdfQuestion(params: {
  pdfBase64: string;
  fileName: string;
  action: 'qa' | 'summary' | 'key_points' | 'flashcards';
  question?: string;
  language: StudyLanguage;
}): Promise<string> {
  const data = await postJson<{ reply: string }>('/api/study/pdf', params);
  return data.reply;
}

export async function solveHomework(params: {
  subject: string;
  question: string;
  imageBase64?: string;
  imageMimeType?: string;
  language: StudyLanguage;
}): Promise<HomeworkSolution> {
  const data = await postJson<{ solution: HomeworkSolution }>('/api/study/homework', params);
  return data.solution;
}

export async function organizeSmartNotes(params: {
  rawText: string;
  subjectHint: string;
  language: StudyLanguage;
}): Promise<{
  title: string;
  subject: string;
  chapter: string;
  summary: string;
  content: string;
  tags: string[];
  flashcards: Array<{ q: string; a: string }>;
}> {
  const data = await postJson<{
    note: {
      title: string;
      subject: string;
      chapter: string;
      summary: string;
      content: string;
      tags: string[];
      flashcards: Array<{ q: string; a: string }>;
    };
  }>('/api/study/organize-notes', params);
  return data.note;
}

export async function generateStudyPlan(params: {
  examName: string;
  examDate: string;
  subjects: string[];
  dailyHours: number;
  targetDate: string;
  startTime: string;
  language: StudyLanguage;
}): Promise<{
  strategy: string;
  blocks: Array<{
    title: string;
    subject: string;
    date: string;
    startTime: string;
    durationMinutes: number;
    priority: TaskPriority;
    notes: string;
  }>;
}> {
  return postJson('/api/study/plan', params);
}

export async function generateQuiz(params: {
  topic: string;
  subject: string;
  difficulty: QuizDifficulty;
  count: number;
  questionType: QuizQuestionType | 'mixed';
  language: StudyLanguage;
  sourceText?: string;
}): Promise<GeneratedQuiz> {
  const data = await postJson<{ quiz: GeneratedQuiz }>('/api/study/quiz', params);
  return data.quiz;
}

export async function transcribeVoice(params: {
  audioBase64: string;
  mimeType: string;
  language: StudyLanguage;
}): Promise<string> {
  const data = await postJson<{ transcript: string }>('/api/study/voice/transcribe', params);
  return data.transcript;
}

export async function synthesizeSpeech(params: {
  text: string;
  language: StudyLanguage;
}): Promise<{ audioBase64: string; mimeType: string }> {
  return postJson('/api/study/voice/speak', params);
}

export type NcertExplainMode = 'full_notes' | 'easy_explain' | 'key_points' | 'ncert_qa' | 'quick_revision';

export interface FullChapterNotes {
  title: string;
  summary: string;
  content: string;
  tags: string[];
  flashcards: Array<{ q: string; a: string }>;
}

export async function explainNcertChapter(params: {
  classNum: number;
  bookTitle: string;
  subject: string;
  chapterTitle: string;
  chapterNumber: number;
  mode: Exclude<NcertExplainMode, 'full_notes'>;
  language: StudyLanguage;
  doubt?: string;
}): Promise<string> {
  const data = await postJson<{ explanation: string }>('/api/study/ncert-explain', params);
  return data.explanation;
}

export async function generateFullChapterNotes(params: {
  classNum: number;
  bookTitle: string;
  subject: string;
  chapterTitle: string;
  chapterNumber: number;
  language: StudyLanguage;
}): Promise<FullChapterNotes> {
  const data = await postJson<{ notes: FullChapterNotes }>('/api/study/ncert-full-notes', params);
  return data.notes;
}

export type FormulaSubject = 'Physics' | 'Chemistry' | 'Maths';
export type FormulaSheetFocus = 'exam_sheet' | 'constants_si' | 'shortcuts_tricks' | 'reactions_identities';

export interface FormulaEntry {
  name: string;
  expression: string;
  variables: string;
  unitOrCondition: string;
  examTip: string;
  highYield: boolean;
}

export interface FormulaSection {
  heading: string;
  chapter: string;
  formulas: FormulaEntry[];
}

export interface FormulaConstant {
  symbol: string;
  name: string;
  value: string;
  note: string;
}

export interface FormulaSheet {
  title: string;
  subject: FormulaSubject;
  classLabel: string;
  overview: string;
  sections: FormulaSection[];
  constants: FormulaConstant[];
  commonTraps: string[];
  tags: string[];
  flashcards: Array<{ q: string; a: string }>;
}

export async function generateFormulaSheet(params: {
  subject: FormulaSubject;
  classNum?: number;
  chapters: string[];
  focus: FormulaSheetFocus;
  language: StudyLanguage;
}): Promise<FormulaSheet> {
  const data = await postJson<{ sheet: FormulaSheet }>('/api/study/formula-sheet', params);
  return data.sheet;
}

