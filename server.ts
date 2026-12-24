import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  apiResponseHardeningMiddleware,
  createConcurrencyGuard,
  createRateLimiter,
  FIREBASE_PROJECT_ID,
  originGuardMiddleware,
  requireFirebaseAuth,
  requireJsonContentType,
  sanitizeRequestBody,
  securityHeadersMiddleware,
  validateAudioUpload,
  validateImageBase64,
  validatePdfBase64,
} from './serverSecurity.ts';
import type { ProtectedRequest } from './serverSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for core text, multimodal PDF/image, and structured JSON interactions
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for transcription and TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const LANGUAGE_INSTRUCTIONS: Record<string, string> = {
  hindi:
    'Respond clearly in natural Hindi using Devanagari script. Keep mathematical symbols, formulas, and standard scientific terms readable.',
  hinglish:
    'Respond naturally in friendly Hinglish (everyday Hindi written in Roman/English script mixed naturally with clear English academic terms, like a sharp Indian tutor explaining to a student).',
  english:
    'Respond clearly in crisp, student-friendly English.',
};

function getLanguageInstruction(language: unknown): string {
  const key = typeof language === 'string' ? language.toLowerCase() : 'hinglish';
  return LANGUAGE_INSTRUCTIONS[key] ?? LANGUAGE_INSTRUCTIONS.hinglish;
}

function getApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('403')) {
    return {
      status: 401,
      message: 'Please check your Gemini API key in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your billing-enabled API key in Settings > Secrets.',
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw.length > 260 ? raw.slice(0, 260) : raw,
  };
}

function extractJson<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware(isProduction));
  app.use(express.json({ limit: '16mb' }));

  // Clean JSON error handler for malformed request bodies or oversized payloads
  app.use((err: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    if (err && err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Uploaded file or payload is too large (max 16 MB).' });
      return;
    }
    next(err);
  });

  // Apply no-store caching & correlation ID to all API routes
  app.use('/api', apiResponseHardeningMiddleware);

  // Health check (public, lightweight)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Pre-auth per-IP flood limiter to block credential/token-spam before JWT verification
  const ipFloodLimiter = createRateLimiter({
    name: 'api-ip-flood',
    windowMs: 60_000,
    maxRequests: 60,
  });

  // Rate limiters & concurrency guard for protected AI API routes
  const standardApiLimiter = createRateLimiter({
    name: 'study-standard',
    windowMs: 60_000,
    maxRequests: 30,
  });
  const heavyApiLimiter = createRateLimiter({
    name: 'study-heavy',
    windowMs: 60_000,
    maxRequests: 12,
  });
  const statusLimiter = createRateLimiter({
    name: 'security-status',
    windowMs: 60_000,
    maxRequests: 20,
  });
  const aiConcurrencyGuard = createConcurrencyGuard(4);

  // Enforce pre-auth IP flood guard, origin validation, JSON content type,
  // body sanitization, Firebase ID token verification, rate limiting, and concurrency cap
  app.use(
    '/api/study',
    ipFloodLimiter,
    originGuardMiddleware,
    requireJsonContentType,
    sanitizeRequestBody,
    requireFirebaseAuth,
    standardApiLimiter,
    aiConcurrencyGuard
  );
  app.use(
    [
      '/api/study/pdf',
      '/api/study/homework',
      '/api/study/voice/transcribe',
      '/api/study/voice/speak',
      '/api/study/ncert-full-notes',
      '/api/study/formula-sheet',
    ],
    heavyApiLimiter
  );

  // Live API & backend protection status endpoint (authenticated, never leaks secrets)
  app.get(
    '/api/security/status',
    ipFloodLimiter,
    originGuardMiddleware,
    requireFirebaseAuth,
    statusLimiter,
    (req: ProtectedRequest, res) => {
      res.json({
        authenticated: true,
        email: req.authUser?.email || '',
        emailVerified: Boolean(req.authUser?.emailVerified),
        authProjectConfigured: Boolean(FIREBASE_PROJECT_ID),
        geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
        originGuardActive: true,
        securityHeadersActive: true,
        ipFloodGuardActive: true,
        bodySanitizerActive: true,
        fileSignatureCheckActive: true,
        noStoreHeadersActive: true,
        concurrencyLimitPerUser: 4,
        rateLimit: {
          standardPerMinute: 30,
          heavyPerMinute: 12,
          ipPerMinute: 60,
          remaining: req.rateLimit?.remaining ?? 20,
          limit: req.rateLimit?.limit ?? 20,
        },
      });
    }
  );

  // 1. Multilingual AI Chat (Hindi, Hinglish, English)
  app.post('/api/study/chat', async (req, res) => {
    try {
      const { messages, language, subject } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Please provide at least one message.' });
        return;
      }

      const cleanMessages = messages.slice(-14).filter(
        (m: { role?: unknown; text?: unknown }) =>
          m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim().length > 0
      );

      if (cleanMessages.length === 0) {
        res.status(400).json({ error: 'Message text cannot be empty.' });
        return;
      }

      const subjectLine =
        typeof subject === 'string' && subject.trim().length > 0 && subject !== 'All Subjects'
          ? `Current study subject focus: ${subject.trim()}.`
          : 'Help across Maths, Science, English, Social Studies, Computer Science, and exam preparation.';

      const systemInstruction = [
        'You are VidyaDesk Tutor, a patient, encouraging, and accurate personal study companion for students.',
        subjectLine,
        getLanguageInstruction(language),
        'If the student writes in a specific language (Hindi, Hinglish, or English), match their chosen preference cleanly.',
        'Format answers with clear headings, concise bullet points, and step-by-step reasoning where helpful. Avoid fluff or robotic phrasing.',
        'For Maths or Science questions, always explain WHY a step works, not just the final answer.',
      ].join('\n');

      const inputSteps = cleanMessages.map((m: { role: 'user' | 'assistant'; text: string }) =>
        m.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.text.slice(0, 8000) }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.text.slice(0, 8000) }] }
      );

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputSteps,
        system_instruction: systemInstruction,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'No response text was returned. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2. PDF Reader (Grounded Q&A, summary, key points, flashcards)
  app.post('/api/study/pdf', async (req, res) => {
    try {
      const { pdfBase64, fileName, action, question, language } = req.body ?? {};
      if (typeof pdfBase64 !== 'string' || pdfBase64.length < 20) {
        res.status(400).json({ error: 'Please upload a valid PDF document first.' });
        return;
      }
      const pdfCheck = validatePdfBase64(pdfBase64);
      if (!pdfCheck.ok) {
        res.status(400).json({ error: pdfCheck.error });
        return;
      }

      const mode = typeof action === 'string' ? action : 'qa';
      let taskPrompt = '';
      if (mode === 'summary') {
        taskPrompt = 'Create a clear chapter summary of this PDF with main headings, core ideas, and important takeaways for exam revision.';
      } else if (mode === 'key_points') {
        taskPrompt = 'Extract the most important definitions, formulas, dates, facts, and exam-likely points from this PDF as structured bullet points.';
      } else if (mode === 'flashcards') {
        taskPrompt = 'Extract 8 high-yield study flashcards directly from this PDF formatted as numbered **Q:** and **A:** pairs.';
      } else {
        const userQ = typeof question === 'string' ? question.trim() : '';
        if (!userQ) {
          res.status(400).json({ error: 'Please enter a question about the PDF.' });
          return;
        }
        taskPrompt = `Answer this student question strictly based on the attached PDF document. Cite relevant sections/concepts from the PDF, and clearly say if the answer is not present in the document.\n\nQuestion: ${userQ.slice(0, 2000)}`;
      }

      const systemInstruction = [
        `You are VidyaDesk PDF Study Assistant helping a student study "${typeof fileName === 'string' ? fileName.slice(0, 120) : 'uploaded document'}".`,
        'Ground every statement strictly in the uploaded PDF. Never invent facts outside the document unless explicitly clarifying a background term.',
        getLanguageInstruction(language),
        'Keep formatting clean with Markdown headings, bold key terms, and crisp bullets.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'document',
            mime_type: 'application/pdf',
            data: pdfBase64,
          },
          {
            type: 'text',
            text: taskPrompt,
          },
        ],
        system_instruction: systemInstruction,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Could not read content from the PDF. Please try a smaller or clearer file.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 3. Homework Solver (Text + optional Image OCR/Vision for Maths, Science, English)
  app.post('/api/study/homework', async (req, res) => {
    try {
      const { subject, question, imageBase64, imageMimeType, language } = req.body ?? {};
      const cleanQ = typeof question === 'string' ? question.trim() : '';
      const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 20;

      if (!cleanQ && !hasImage) {
        res.status(400).json({ error: 'Please type a homework question or upload a photo of the problem.' });
        return;
      }

      const subj = typeof subject === 'string' && subject.trim() ? subject.trim() : 'Maths';
      const systemInstruction = [
        `You are VidyaDesk Homework Coach specializing in ${subj}.`,
        getLanguageInstruction(language),
        'Never dump only the final answer. Break down the solution cleanly into:',
        '1. Understanding what is given and what to find',
        '2. Step-by-step solution (explaining "why and how" at each step)',
        '3. Final answer clearly highlighted',
        '4. Common mistake to avoid',
        '5. One similar practice question (without revealing the answer immediately)',
        'If an image is attached, first transcribe the problem accurately, then solve it carefully.',
      ].join('\n');

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (hasImage) {
        const imageCheck = validateImageBase64(imageBase64);
        if (!imageCheck.ok) {
          res.status(400).json({ error: imageCheck.error });
          return;
        }
        inputBlocks.push({
          type: 'image',
          mime_type: imageCheck.mimeType,
          data: imageBase64,
        });
      }

      inputBlocks.push({
        type: 'text',
        text: cleanQ || `Solve the ${subj} problem shown in this image with complete step-by-step reasoning.`,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedProblem: { type: 'string', description: 'Clean statement of the question.' },
              conceptUsed: { type: 'string', description: 'Core formula, theorem, or grammar rule used.' },
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    work: { type: 'string' },
                    whyItWorks: { type: 'string' },
                  },
                  required: ['title', 'work', 'whyItWorks'],
                },
              },
              finalAnswer: { type: 'string' },
              commonMistake: { type: 'string' },
              practiceQuestion: { type: 'string' },
            },
            required: ['detectedProblem', 'conceptUsed', 'steps', 'finalAnswer', 'commonMistake', 'practiceQuestion'],
          },
        },
        store: false,
      });

      const parsed = extractJson<{
        detectedProblem: string;
        conceptUsed: string;
        steps: Array<{ title: string; work: string; whyItWorks: string }>;
        finalAnswer: string;
        commonMistake: string;
        practiceQuestion: string;
      } | null>(interaction.output_text, null);

      if (!parsed || !Array.isArray(parsed.steps)) {
        res.status(502).json({ error: 'Could not structure the solution. Please retry with a clearer question.' });
        return;
      }

      res.json({ solution: parsed });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 4. Smart Notes Organizer
  app.post('/api/study/organize-notes', async (req, res) => {
    try {
      const { rawText, subjectHint, language } = req.body ?? {};
      if (typeof rawText !== 'string' || rawText.trim().length < 10) {
        res.status(400).json({ error: 'Please paste or write some raw notes (at least a few words) to organize.' });
        return;
      }

      const systemInstruction = [
        'You are VidyaDesk Smart Notes Organizer.',
        'Transform raw lecture notes, textbook excerpts, or messy ideas into clean, exam-ready structured study notes.',
        getLanguageInstruction(language),
        'Return well-organized Markdown in `content` using clear ## headings, concise bullet points, and bold key terms.',
        'Create 3 to 6 short high-yield flashcards (`q` and `a`) and 2 to 5 concise subject/chapter tags.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Subject hint: ${typeof subjectHint === 'string' && subjectHint.trim() ? subjectHint.trim() : 'Auto-detect'}\n\nRaw Notes:\n${rawText.slice(0, 14000)}`,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Crisp note title (max 100 chars).' },
              subject: { type: 'string', description: 'Primary subject name (e.g., Physics, Maths, Biology, History, English).' },
              chapter: { type: 'string', description: 'Chapter or topic name.' },
              summary: { type: 'string', description: 'Concise 2-3 sentence revision summary.' },
              content: { type: 'string', description: 'Structured Markdown notes with headings and bullet points.' },
              tags: {
                type: 'array',
                items: { type: 'string' },
              },
              flashcards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    q: { type: 'string' },
                    a: { type: 'string' },
                  },
                  required: ['q', 'a'],
                },
              },
            },
            required: ['title', 'subject', 'chapter', 'summary', 'content', 'tags', 'flashcards'],
          },
        },
        store: false,
      });

      const organized = extractJson<{
        title: string;
        subject: string;
        chapter: string;
        summary: string;
        content: string;
        tags: string[];
        flashcards: Array<{ q: string; a: string }>;
      } | null>(interaction.output_text, null);

      if (!organized || !organized.title) {
        res.status(502).json({ error: 'Could not organize notes. Please try again.' });
        return;
      }

      res.json({
        note: {
          title: organized.title.slice(0, 160),
          subject: (organized.subject || 'General').slice(0, 60),
          chapter: (organized.chapter || '').slice(0, 100),
          summary: (organized.summary || '').slice(0, 2000),
          content: (organized.content || rawText).slice(0, 15000),
          tags: Array.isArray(organized.tags) ? organized.tags.slice(0, 10).map((t) => String(t).slice(0, 60)) : [],
          flashcards: Array.isArray(organized.flashcards)
            ? organized.flashcards
                .slice(0, 12)
                .filter((f) => f && f.q && f.a)
                .map((f) => ({ q: String(f.q).slice(0, 480), a: String(f.a).slice(0, 950) }))
            : [],
        },
      });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 5. Study Planner Timetable Generator
  app.post('/api/study/plan', async (req, res) => {
    try {
      const { examName, examDate, subjects, dailyHours, targetDate, startTime, language } = req.body ?? {};
      const subjectList = Array.isArray(subjects)
        ? subjects.map((s) => String(s).trim()).filter(Boolean)
        : typeof subjects === 'string'
        ? subjects.split(',').map((s) => s.trim()).filter(Boolean)
        : [];

      if (subjectList.length === 0) {
        res.status(400).json({ error: 'Please enter at least one subject to build a timetable.' });
        return;
      }

      const hours = Math.min(10, Math.max(1, Number(dailyHours) || 3));
      const dateStr =
        typeof targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
          ? targetDate
          : new Date().toISOString().slice(0, 10);
      const start =
        typeof startTime === 'string' && /^\d{2}:\d{2}$/.test(startTime)
          ? startTime
          : '17:00';

      const systemInstruction = [
        'You are VidyaDesk Study Planner.',
        'Generate a balanced, realistic daily study timetable for a student with short breaks between heavy blocks (do not return break rows, only study blocks with appropriate gap times).',
        getLanguageInstruction(language),
        `Generate 3 to 6 concrete study blocks for date ${dateStr}, starting from ${start}, totalling roughly ${hours * 60} minutes.`,
        'Every `startTime` must be HH:MM (24-hour). `durationMinutes` between 25 and 90.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Exam: ${examName || 'Upcoming Test'}\nExam Date: ${examDate || 'Soon'}\nSubjects: ${subjectList.join(', ')}\nAvailable Hours: ${hours}\nTarget Date: ${dateStr}\nStart Time: ${start}`,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              strategy: { type: 'string', description: 'One concise tip about how to tackle today.' },
              blocks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    subject: { type: 'string' },
                    startTime: { type: 'string' },
                    durationMinutes: { type: 'integer' },
                    priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                    notes: { type: 'string' },
                  },
                  required: ['title', 'subject', 'startTime', 'durationMinutes', 'priority', 'notes'],
                },
              },
            },
            required: ['strategy', 'blocks'],
          },
        },
        store: false,
      });

      const plan = extractJson<{
        strategy: string;
        blocks: Array<{
          title: string;
          subject: string;
          startTime: string;
          durationMinutes: number;
          priority: 'low' | 'medium' | 'high';
          notes: string;
        }>;
      } | null>(interaction.output_text, null);

      if (!plan || !Array.isArray(plan.blocks) || plan.blocks.length === 0) {
        res.status(502).json({ error: 'Could not generate timetable blocks. Please try again.' });
        return;
      }

      const normalizedBlocks = plan.blocks.slice(0, 8).map((b, idx) => ({
        title: String(b.title || `Study Session ${idx + 1}`).slice(0, 160),
        subject: String(b.subject || subjectList[0]).slice(0, 60),
        date: dateStr,
        startTime: /^\d{2}:\d{2}$/.test(b.startTime) ? b.startTime : start,
        durationMinutes: Math.min(240, Math.max(15, Math.round(Number(b.durationMinutes) || 45))),
        priority: b.priority === 'high' || b.priority === 'low' ? b.priority : 'medium',
        notes: String(b.notes || '').slice(0, 480),
      }));

      res.json({ strategy: plan.strategy || '', blocks: normalizedBlocks });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 6. Quiz Generator
  app.post('/api/study/quiz', async (req, res) => {
    try {
      const { topic, subject, difficulty, count, questionType, language, sourceText } = req.body ?? {};
      const cleanTopic = typeof topic === 'string' ? topic.trim() : '';
      const cleanSource = typeof sourceText === 'string' ? sourceText.trim() : '';

      if (!cleanTopic && !cleanSource) {
        res.status(400).json({ error: 'Please enter a chapter or topic to generate practice questions.' });
        return;
      }

      const numQuestions = Math.min(10, Math.max(3, Number(count) || 5));
      const diff = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
      const qMode =
        questionType === 'mcq' || questionType === 'true_false' || questionType === 'short_answer'
          ? questionType
          : 'mixed';

      const systemInstruction = [
        'You are VidyaDesk Quiz Generator.',
        `Create exactly ${numQuestions} high-quality exam-style practice questions at ${diff} difficulty.`,
        `Question type mode: ${qMode}. (If mixed, combine mcq, true_false, and short_answer).`,
        getLanguageInstruction(language),
        'For `mcq`, provide 4 concise distinct options and set `correctAnswer` to the exact option string.',
        'For `true_false`, set `options` to ["True", "False"] and `correctAnswer` to "True" or "False".',
        'For `short_answer`, set `options` to [] and provide a crisp model answer in `correctAnswer`.',
        'Every question must include a clear `explanation` and a short `subtopic` label.',
      ].join('\n');

      const prompt = cleanSource
        ? `Topic: ${cleanTopic || 'Uploaded Study Material'}\nSubject: ${subject || 'General'}\n\nSource Material:\n${cleanSource.slice(0, 12000)}`
        : `Topic / Chapter: ${cleanTopic}\nSubject: ${subject || 'General'}\nDifficulty: ${diff}\nCount: ${numQuestions}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              subject: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    type: { type: 'string', enum: ['mcq', 'true_false', 'short_answer'] },
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctAnswer: { type: 'string' },
                    explanation: { type: 'string' },
                    subtopic: { type: 'string' },
                  },
                  required: ['id', 'type', 'question', 'options', 'correctAnswer', 'explanation', 'subtopic'],
                },
              },
            },
            required: ['title', 'subject', 'questions'],
          },
        },
        store: false,
      });

      const quiz = extractJson<{
        title: string;
        subject: string;
        questions: Array<{
          id: string;
          type: 'mcq' | 'true_false' | 'short_answer';
          question: string;
          options: string[];
          correctAnswer: string;
          explanation: string;
          subtopic: string;
        }>;
      } | null>(interaction.output_text, null);

      if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        res.status(502).json({ error: 'Could not generate quiz questions. Please retry.' });
        return;
      }

      res.json({ quiz });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 7. Voice Assistant: Transcribe recorded audio via Gemini 3.5 Transcribe
  app.post('/api/study/voice/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType, language } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.length < 40) {
        res.status(400).json({ error: 'No audio recording received. Please try recording again.' });
        return;
      }
      const audioCheck = validateAudioUpload(audioBase64, mimeType);
      if (!audioCheck.ok) {
        res.status(400).json({ error: audioCheck.error });
        return;
      }
      const cleanMime = audioCheck.mimeType;

      const langHint =
        language === 'hindi'
          ? 'The speaker may be speaking Hindi.'
          : language === 'hinglish'
          ? 'The speaker may be speaking Hinglish (mixing Hindi and English).'
          : 'Transcribe accurately in the language spoken.';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: cleanMime,
          },
          {
            type: 'text',
            text: `Transcribe this student study question accurately. ${langHint} Return only the spoken words.`,
          },
        ],
        store: false,
      });

      const transcript = interaction.output_text?.trim();
      if (!transcript) {
        res.status(422).json({ error: 'Could not hear a clear question. Please speak closer to the mic and try again.' });
        return;
      }

      res.json({ transcript });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 8. Voice Assistant: Speak response via Gemini 3.8 Flash Lite TTS (WAV)
  app.post('/api/study/voice/speak', async (req, res) => {
    try {
      const { text, language } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length === 0) {
        res.status(400).json({ error: 'No text provided to speak.' });
        return;
      }

      // Trim markdown symbols so spoken voice sounds natural
      const spokenText = text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[#*_`>~]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      const langCode = language === 'hindi' || language === 'hinglish' ? 'hi-IN' : 'en-IN';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, clear, encouraging Indian study tutor speaking at a steady pace',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: langCode,
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Audio synthesis did not return audio data.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 9. NCERT CBSE Class 1-12 Easy Chapter Explainer
  app.post('/api/study/ncert-explain', async (req, res) => {
    try {
      const {
        classNum,
        bookTitle,
        subject,
        chapterTitle,
        chapterNumber,
        mode,
        language,
        doubt,
      } = req.body ?? {};

      const cls = Math.min(12, Math.max(1, Math.round(Number(classNum) || 10)));
      const cleanChapter = typeof chapterTitle === 'string' ? chapterTitle.trim() : '';
      const cleanBook = typeof bookTitle === 'string' ? bookTitle.trim() : 'NCERT';
      const cleanSubject = typeof subject === 'string' ? subject.trim() : 'General';
      if (!cleanChapter) {
        res.status(400).json({ error: 'Please select an NCERT chapter.' });
        return;
      }

      const stageTone =
        cls <= 3
          ? 'Use very gentle, joyful, short sentences like teaching a young child with everyday home examples and fun mini-activities.'
          : cls <= 5
          ? 'Use simple, friendly storytelling with clear real-life examples suitable for a primary school student.'
          : cls <= 8
          ? 'Use crystal-clear, easy middle-school language with intuitive analogies, clean bullets, and simple examples.'
          : cls <= 10
          ? 'Explain in super easy language first, then link cleanly to CBSE Board exam definitions, key formulas/dates, and scoring tips.'
          : 'Break down tough senior-secondary concepts from zero in very easy intuitive language, then show exact NCERT formulas, derivations/rules, and exam takeaways.';

      const modeInstructions: Record<string, string> = {
        easy_explain:
          'Explain the ENTIRE chapter in super easy-to-understand ("easy to easy") language from start to finish: ## Chapter Story / Big Idea, ## Topic-by-Topic Simple Explanation, ## Daily-Life Examples, ## Quick Takeaway.',
        key_points:
          'Give crisp exam-ready ## Important Definitions, ## Key Formulas / Rules / Dates, ## Must-Remember Points, and ## Common Mistakes Students Make.',
        ncert_qa:
          'Provide 6 to 8 important NCERT textbook-style questions (mixing short answer, reasoning, and long answer) with clear, easy-to-memorize step-by-step answers.',
        quick_revision:
          'Create a crisp 5-minute revision sheet with ## One-Line Summary, ## Core Flow / Bullet Map, ## Memory Tricks (Mnemonics), and ## 3 Quick Self-Check Questions.',
      };

      const selectedMode =
        typeof mode === 'string' && modeInstructions[mode]
          ? modeInstructions[mode]
          : modeInstructions.easy_explain;

      const userPrompt =
        typeof doubt === 'string' && doubt.trim().length > 0
          ? `Student has a specific doubt about Class ${cls} NCERT ${cleanBook} (${cleanSubject}), Chapter ${chapterNumber || ''}: "${cleanChapter}".\n\nDoubt: ${doubt.trim().slice(0, 1500)}\n\nAnswer this doubt in the easiest possible way with a simple example.`
          : `Explain Class ${cls} NCERT CBSE textbook "${cleanBook}" (${cleanSubject}), Chapter ${chapterNumber || ''}: "${cleanChapter}".\n\nMode task: ${selectedMode}`;

      const systemInstruction = [
        `You are VidyaDesk NCERT Teacher helping a Class ${cls} CBSE student master their chapter effortlessly.`,
        stageTone,
        getLanguageInstruction(language),
        'Use clean Markdown headings (##), bullet points, and bold key terms so the student can read fast without getting overwhelmed.',
        'Avoid robotic filler or mentioning AI models.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
      });

      const explanation = interaction.output_text?.trim();
      if (!explanation) {
        res.status(502).json({ error: 'Could not generate chapter explanation. Please retry.' });
        return;
      }

      res.json({ explanation });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 10. NCERT Full Chapter Notes (Whole Chapter Structured Notes + Flashcards)
  app.post('/api/study/ncert-full-notes', async (req, res) => {
    try {
      const { classNum, bookTitle, subject, chapterTitle, chapterNumber, language } = req.body ?? {};
      const cls = Math.min(12, Math.max(1, Math.round(Number(classNum) || 10)));
      const cleanChapter = typeof chapterTitle === 'string' ? chapterTitle.trim() : '';
      const cleanBook = typeof bookTitle === 'string' ? bookTitle.trim() : 'NCERT';
      const cleanSubject = typeof subject === 'string' ? subject.trim() : 'General';
      if (!cleanChapter) {
        res.status(400).json({ error: 'Please select an NCERT chapter.' });
        return;
      }

      const stageTone =
        cls <= 3
          ? 'Keep notes gentle, short, joyful, and easy for a young child to read with parents or teachers.'
          : cls <= 5
          ? 'Keep notes simple, friendly, and example-rich for a primary school student.'
          : cls <= 8
          ? 'Write clear, well-structured middle-school notes with simple analogies and textbook-accurate facts.'
          : cls <= 10
          ? 'Write thorough CBSE Board-ready chapter notes covering EVERY topic simply, with definitions, formulas/dates, solved examples, and scoring tips.'
          : 'Write comprehensive, easy-to-follow senior-secondary chapter notes covering EVERY major concept, formula, derivation outline/rule, exception, and exam takeaway.';

      const systemInstruction = [
        `You are VidyaDesk NCERT Notes Author writing COMPLETE whole-chapter notes for Class ${cls} CBSE textbook "${cleanBook}" (${cleanSubject}), Chapter ${chapterNumber || ''}: "${cleanChapter}".`,
        stageTone,
        getLanguageInstruction(language),
        'Inside `content`, produce clean, comprehensive Markdown covering:',
        '1. ## Chapter Overview (Big Picture)',
        '2. ## Complete Topic-by-Topic Notes (cover EVERY major section and concept in the chapter cleanly)',
        '3. ## Key Terms & Definitions (concise bullet list)',
        '4. ## Important Formulas / Rules / Dates / Events',
        '5. ## Worked Examples / Practical Illustrations',
        '6. ## Exam Tips & Common Mistakes',
        '7. ## Self-Revision Checklist',
        'Also provide a crisp `summary` (2-4 sentences), 3 to 6 short `tags`, and 6 to 8 high-yield `flashcards` (`q` and `a`).',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Write complete whole-chapter study notes for Class ${cls} NCERT ${cleanBook} (${cleanSubject}), Chapter ${chapterNumber || ''}: "${cleanChapter}".`,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              content: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
              flashcards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    q: { type: 'string' },
                    a: { type: 'string' },
                  },
                  required: ['q', 'a'],
                },
              },
            },
            required: ['title', 'summary', 'content', 'tags', 'flashcards'],
          },
        },
        store: false,
      });

      const parsed = extractJson<{
        title: string;
        summary: string;
        content: string;
        tags: string[];
        flashcards: Array<{ q: string; a: string }>;
      } | null>(interaction.output_text, null);

      if (!parsed || !parsed.content) {
        res.status(502).json({ error: 'Could not generate full chapter notes. Please retry.' });
        return;
      }

      res.json({
        notes: {
          title: String(parsed.title || `Class ${cls} · ${cleanChapter}`).slice(0, 160),
          summary: String(parsed.summary || '').slice(0, 2000),
          content: String(parsed.content || '').slice(0, 15000),
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.slice(0, 10).map((t) => String(t).slice(0, 60))
            : [`class-${cls}`, cleanSubject.toLowerCase()],
          flashcards: Array.isArray(parsed.flashcards)
            ? parsed.flashcards
                .slice(0, 12)
                .filter((f) => f && f.q && f.a)
                .map((f) => ({ q: String(f.q).slice(0, 480), a: String(f.a).slice(0, 950) }))
            : [],
        },
      });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 11. PCM Formula Sheet Generator (Physics, Chemistry, Maths quick exam revision)
  app.post('/api/study/formula-sheet', async (req, res) => {
    try {
      const { subject, classNum, chapters, focus, language } = req.body ?? {};
      const validSubject =
        subject === 'Physics' || subject === 'Chemistry' || subject === 'Maths' ? subject : 'Physics';
      const chapterList = Array.isArray(chapters)
        ? chapters.map((c) => String(c).trim()).filter(Boolean).slice(0, 6)
        : typeof chapters === 'string' && chapters.trim()
        ? [chapters.trim()]
        : [];

      if (chapterList.length === 0) {
        res.status(400).json({ error: 'Please select at least one chapter or enter a topic.' });
        return;
      }

      const cls =
        typeof classNum === 'number' && classNum >= 1 && classNum <= 12
          ? Math.round(classNum)
          : null;
      const classLabel = cls ? `Class ${cls}` : 'Exam Revision';

      const focusPrompts: Record<string, string> = {
        exam_sheet:
          'Generate a comprehensive yet crisp exam-ready formula sheet covering every essential formula, law, identity, and standard result across the selected chapters. Mark the most frequently tested ones with `highYield: true`.',
        constants_si:
          'Emphasize fundamental physical/chemical constants, SI units, dimensional formulas, unit conversions, standard values, and exact boundary conditions alongside core equations.',
        shortcuts_tricks:
          'Focus on fast-solving exam shortcuts, special-case formulas, graph slopes/areas, memory mnemonics, and quick approximation tricks used in boards and competitive exams.',
        reactions_identities:
          validSubject === 'Chemistry'
            ? 'Focus on key balanced equations, named reactions, reagents, conditions, periodic trends, and quantitative laws.'
            : validSubject === 'Maths'
            ? 'Focus on key identities, standard derivatives/integrals, theorems, expansions, and property tables.'
            : 'Focus on key laws, vector/scalar forms, proportionalities, sign conventions, and circuit/optics rules.',
      };

      const selectedFocus =
        typeof focus === 'string' && focusPrompts[focus] ? focusPrompts[focus] : focusPrompts.exam_sheet;

      const systemInstruction = [
        `You are VidyaDesk Formula Sheet Author preparing a crystal-clear, exam-accurate ${validSubject} formula sheet for ${classLabel} CBSE/NCERT revision.`,
        getLanguageInstruction(language),
        selectedFocus,
        'Formatting rules for clean display (DO NOT use raw LaTeX delimiters like \\frac or $...$; write crisp readable Unicode math symbols like ×, ÷, √, π, θ, Δ, ∑, ∫, →, ⇌, ≤, ≥, ±, ², ³, ₀, ₁, ₂, ε₀, μ₀, λ, ω, α, β, γ, ∞ so every expression reads cleanly on screen and in print!):',
        '- Group formulas into 2 to 5 logical `sections` with clear `heading` and `chapter` label.',
        '- Include 4 to 7 formulas per section (keep total formulas crisp, high-density, and scannable).',
        '- For every formula provide: `name`, `expression` (clean Unicode math), `variables` (what each symbol means), `unitOrCondition` (SI unit, validity condition, or sign rule), `examTip` (1 concise line), and `highYield` (boolean).',
        '- Include 4 to 8 key `constants` (for Physics: physical constants/units; for Chemistry: R, F, NA, STP, key values; for Maths: standard trig/log/calculus values).',
        '- Include 3 to 5 `commonTraps` (frequent sign errors, unit traps, or exam pitfalls).',
        '- Include 6 short `flashcards` (`q` asking for a formula/law/value, `a` giving the crisp expression and condition).',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Subject: ${validSubject}\nLevel: ${classLabel}\nSelected Chapters / Topics:\n${chapterList.map((c, i) => `${i + 1}. ${c}`).join('\n')}\n\nBuild the quick exam revision formula sheet now.`,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              overview: { type: 'string' },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    heading: { type: 'string' },
                    chapter: { type: 'string' },
                    formulas: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          expression: { type: 'string' },
                          variables: { type: 'string' },
                          unitOrCondition: { type: 'string' },
                          examTip: { type: 'string' },
                          highYield: { type: 'boolean' },
                        },
                        required: ['name', 'expression', 'variables', 'unitOrCondition', 'examTip', 'highYield'],
                      },
                    },
                  },
                  required: ['heading', 'chapter', 'formulas'],
                },
              },
              constants: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    symbol: { type: 'string' },
                    name: { type: 'string' },
                    value: { type: 'string' },
                    note: { type: 'string' },
                  },
                  required: ['symbol', 'name', 'value', 'note'],
                },
              },
              commonTraps: {
                type: 'array',
                items: { type: 'string' },
              },
              tags: {
                type: 'array',
                items: { type: 'string' },
              },
              flashcards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    q: { type: 'string' },
                    a: { type: 'string' },
                  },
                  required: ['q', 'a'],
                },
              },
            },
            required: ['title', 'overview', 'sections', 'constants', 'commonTraps', 'tags', 'flashcards'],
          },
        },
        store: false,
      });

      const parsed = extractJson<{
        title?: string;
        overview?: string;
        sections?: Array<{
          heading?: string;
          chapter?: string;
          formulas?: Array<{
            name?: string;
            expression?: string;
            variables?: string;
            unitOrCondition?: string;
            examTip?: string;
            highYield?: boolean;
          }>;
        }>;
        constants?: Array<{ symbol?: string; name?: string; value?: string; note?: string }>;
        commonTraps?: string[];
        tags?: string[];
        flashcards?: Array<{ q?: string; a?: string }>;
      } | null>(interaction.output_text, null);

      if (!parsed || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
        res.status(502).json({ error: 'Could not generate formula sheet. Please retry.' });
        return;
      }

      const rawTags = Array.isArray(parsed.tags)
        ? parsed.tags.map((t) => String(t).trim().slice(0, 50)).filter(Boolean)
        : [];
      const ensuredTags = Array.from(
        new Set(['formula-sheet', validSubject.toLowerCase(), ...(cls ? [`class-${cls}`] : []), ...rawTags])
      ).slice(0, 10);

      res.json({
        sheet: {
          title: String(parsed.title || `${validSubject} Formula Sheet · ${chapterList[0]}`).slice(0, 160),
          subject: validSubject,
          classLabel,
          overview: String(parsed.overview || '').slice(0, 600),
          sections: parsed.sections.slice(0, 6).map((sec) => ({
            heading: String(sec.heading || 'Key Formulas').slice(0, 100),
            chapter: String(sec.chapter || chapterList[0]).slice(0, 100),
            formulas: Array.isArray(sec.formulas)
              ? sec.formulas
                  .slice(0, 10)
                  .filter((f) => f && f.name && f.expression)
                  .map((f) => ({
                    name: String(f.name).slice(0, 120),
                    expression: String(f.expression).slice(0, 300),
                    variables: String(f.variables || '').slice(0, 260),
                    unitOrCondition: String(f.unitOrCondition || '').slice(0, 160),
                    examTip: String(f.examTip || '').slice(0, 220),
                    highYield: Boolean(f.highYield),
                  }))
              : [],
          })).filter((s) => s.formulas.length > 0),
          constants: Array.isArray(parsed.constants)
            ? parsed.constants
                .slice(0, 10)
                .filter((c) => c && c.name && c.value)
                .map((c) => ({
                  symbol: String(c.symbol || '—').slice(0, 30),
                  name: String(c.name).slice(0, 100),
                  value: String(c.value).slice(0, 100),
                  note: String(c.note || '').slice(0, 140),
                }))
            : [],
          commonTraps: Array.isArray(parsed.commonTraps)
            ? parsed.commonTraps.slice(0, 6).map((t) => String(t).slice(0, 240)).filter(Boolean)
            : [],
          tags: ensuredTags,
          flashcards: Array.isArray(parsed.flashcards)
            ? parsed.flashcards
                .slice(0, 10)
                .filter((f) => f && f.q && f.a)
                .map((f) => ({ q: String(f.q).slice(0, 480), a: String(f.a).slice(0, 950) }))
            : [],
        },
      });
    } catch (err) {
      const info = getApiErrorMessage(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Catch-all for unknown /api routes so errors return JSON, not HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Final error handler to prevent stack trace leaks
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
  });

  // Mount Vite middleware in development or static dist in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`VidyaDesk server running on http://localhost:${PORT}`);
  });

  // Harden Node HTTP timeouts against slow-client / hung-connection exhaustion
  server.requestTimeout = 90_000;
  server.headersTimeout = 30_000;
  server.keepAliveTimeout = 65_000;

  // Graceful shutdown for clean container restarts
  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start VidyaDesk server:', err);
  process.exit(1);
});
