import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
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
} from '../types/study';
import { getTodayDateString } from '../types/study';

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function safeFlashcards(cards: Flashcard[] | undefined): Flashcard[] {
  if (!Array.isArray(cards)) return [];
  return cards
    .filter((c) => c && typeof c.q === 'string' && typeof c.a === 'string' && c.q.trim() && c.a.trim())
    .slice(0, 20)
    .map((c) => ({ q: c.q.trim().slice(0, 500), a: c.a.trim().slice(0, 1000) }));
}

function safeTags(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .map((t) => String(t).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 10);
}

// --- Profile ---
export async function getOrCreateProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile = {
      ownerId: user.uid,
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Student', 100) || 'Student',
      email: clampStr(user.email || '', 160),
      preferredLanguage: 'hinglish' as StudyLanguage,
      dailyGoalMinutes: 120,
      examName: 'Final Exams',
      examDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateProfileSettings(
  user: User,
  updates: {
    displayName: string;
    preferredLanguage: StudyLanguage;
    dailyGoalMinutes: number;
    examName: string;
    examDate: string;
  }
): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(updates.examDate) ? updates.examDate : '';
    await updateDoc(ref, {
      displayName: clampStr(updates.displayName, 100) || 'Student',
      preferredLanguage: updates.preferredLanguage,
      dailyGoalMinutes: Math.min(720, Math.max(15, Math.round(updates.dailyGoalMinutes || 120))),
      examName: clampStr(updates.examName, 100),
      examDate: validDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Smart Notes ---
export async function listSmartNotes(uid: string): Promise<SmartNote[]> {
  const path = `users/${uid}/notes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'notes'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SmartNote, 'id'>) }))
      .sort((a, b) => (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSmartNote(
  uid: string,
  input: {
    title: string;
    subject: string;
    chapter?: string;
    summary?: string;
    content: string;
    tags?: string[];
    flashcards?: Flashcard[];
    source: NoteSource;
  }
): Promise<string> {
  const path = `users/${uid}/notes`;
  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'notes'), {
      ownerId: uid,
      title: clampStr(input.title, 160) || 'Untitled Note',
      subject: clampStr(input.subject, 60) || 'General',
      chapter: clampStr(input.chapter, 100),
      summary: clampStr(input.summary, 2000),
      content: (input.content || '').slice(0, 15000),
      tags: safeTags(input.tags),
      flashcards: safeFlashcards(input.flashcards),
      source: input.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSmartNote(
  uid: string,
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
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), {
      title: clampStr(input.title, 160) || 'Untitled Note',
      subject: clampStr(input.subject, 60) || 'General',
      chapter: clampStr(input.chapter, 100),
      summary: clampStr(input.summary, 2000),
      content: (input.content || '').slice(0, 15000),
      tags: safeTags(input.tags),
      flashcards: safeFlashcards(input.flashcards),
      source: input.source,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSmartNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Study Planner Tasks ---
export async function listStudyTasks(uid: string): Promise<StudyTask[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTask, 'id'>) }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStudyTask(
  uid: string,
  input: {
    title: string;
    subject: string;
    date: string;
    startTime: string;
    durationMinutes: number;
    priority: TaskPriority;
    reminderEnabled: boolean;
    notes?: string;
  }
): Promise<string> {
  const path = `users/${uid}/tasks`;
  try {
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayDateString();
    const validTime = /^\d{2}:\d{2}$/.test(input.startTime) ? input.startTime : '17:00';
    const docRef = await addDoc(collection(db, 'users', uid, 'tasks'), {
      ownerId: uid,
      title: clampStr(input.title, 160) || 'Study Block',
      subject: clampStr(input.subject, 60) || 'General',
      date: validDate,
      startTime: validTime,
      durationMinutes: Math.min(480, Math.max(5, Math.round(input.durationMinutes || 45))),
      priority: input.priority,
      completed: false,
      reminderEnabled: Boolean(input.reminderEnabled),
      notes: clampStr(input.notes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleStudyTask(uid: string, taskId: string, completed: boolean): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudyTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Quiz Results ---
export async function listQuizResults(uid: string): Promise<QuizResult[]> {
  const path = `users/${uid}/quizResults`;
  try {
    const q = query(
      collection(db, 'users', uid, 'quizResults'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizResult, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordQuizResult(
  uid: string,
  input: {
    topic: string;
    subject: string;
    difficulty: QuizDifficulty;
    language: StudyLanguage;
    score: number;
    totalQuestions: number;
    correctCount: number;
    weakTopics: string[];
  }
): Promise<string> {
  const path = `users/${uid}/quizResults`;
  try {
    const total = Math.min(50, Math.max(1, Math.round(input.totalQuestions)));
    const correct = Math.min(total, Math.max(0, Math.round(input.correctCount)));
    const score = Math.min(100, Math.max(0, Math.round((correct / total) * 100)));
    const docRef = await addDoc(collection(db, 'users', uid, 'quizResults'), {
      ownerId: uid,
      topic: clampStr(input.topic, 160) || 'Practice Quiz',
      subject: clampStr(input.subject, 60) || 'General',
      difficulty: input.difficulty,
      language: input.language,
      score,
      totalQuestions: total,
      correctCount: correct,
      weakTopics: safeTags(input.weakTopics),
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Study Sessions (Streak & Weekly Progress) ---
export async function listStudySessions(uid: string): Promise<StudySession[]> {
  const path = `users/${uid}/studySessions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'studySessions'),
      where('ownerId', '==', uid),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StudySession, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logStudySession(
  uid: string,
  input: {
    subject: string;
    activityType: ActivityType;
    minutes: number;
    date?: string;
  }
): Promise<string> {
  const path = `users/${uid}/studySessions`;
  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'studySessions'), {
      ownerId: uid,
      date: input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayDateString(),
      subject: clampStr(input.subject, 60) || 'General',
      activityType: input.activityType,
      minutes: Math.min(480, Math.max(1, Math.round(input.minutes || 10))),
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Chat Messages ---
export async function listChatMessages(uid: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/chatMessages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chatMessages'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
      .sort((a, b) => (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveChatMessage(
  uid: string,
  input: {
    role: 'user' | 'assistant';
    text: string;
    language: StudyLanguage;
    subject: string;
  }
): Promise<string> {
  const path = `users/${uid}/chatMessages`;
  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'chatMessages'), {
      ownerId: uid,
      role: input.role,
      text: (input.text || '').trim().slice(0, 12000),
      language: input.language,
      subject: clampStr(input.subject, 60),
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteChatMessage(uid: string, messageId: string): Promise<void> {
  const path = `users/${uid}/chatMessages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'chatMessages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
