import { useState, useRef, useEffect } from 'react';
import { Send, BookmarkPlus, Volume2, Trash2, Loader2 } from 'lucide-react';
import type { ChatMessage, StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS, SUBJECT_OPTIONS } from '../types/study';
import { sendTutorChat, synthesizeSpeech } from '../lib/studyApi';
import { MarkdownView } from './MarkdownView';

interface AiChatViewProps {
  messages: ChatMessage[];
  defaultLanguage: StudyLanguage;
  onAddMessage: (role: 'user' | 'assistant', text: string, language: StudyLanguage, subject: string) => Promise<void>;
  onClearMessages: () => Promise<void>;
  onSaveToNotes: (title: string, subject: string, content: string, source: 'chat') => Promise<void>;
  onLogStudy: (subject: string, minutes: number, activityType: 'chat') => Promise<void>;
}

const STARTERS = [
  'Newton ka second law simple Hinglish example ke saath samjhao.',
  'Quadratic equations solve karne ke 3 easy tips do.',
  'Photosynthesis ki process short bullet points mein Hindi mein batao.',
  'Explain active vs passive voice with 4 exam examples.',
];

export function AiChatView({
  messages,
  defaultLanguage,
  onAddMessage,
  onClearMessages,
  onSaveToNotes,
  onLogStudy,
}: AiChatViewProps) {
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [subject, setSubject] = useState('All Subjects');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const handleSend = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || loading) return;
    setError('');
    setInput('');
    setLoading(true);
    try {
      await onAddMessage('user', prompt, language, subject);
      const historyPayload = [
        ...messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        { role: 'user' as const, text: prompt },
      ];
      const reply = await sendTutorChat({
        messages: historyPayload,
        language,
        subject,
      });
      await onAddMessage('assistant', reply, language, subject);
      await onLogStudy(subject === 'All Subjects' ? 'General' : subject, 5, 'chat');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the tutor right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSpeak = async (msg: ChatMessage) => {
    if (speakingId === msg.id) {
      audioRef.current?.pause();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(msg.id);
    setError('');
    try {
      const { audioBase64, mimeType } = await synthesizeSpeech({
        text: msg.text,
        language: msg.language || language,
      });
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      await audio.play();
    } catch (err) {
      setSpeakingId(null);
      setError(err instanceof Error ? err.message : 'Could not play voice audio.');
    }
  };

  const handleSave = async (msg: ChatMessage) => {
    setSavingId(msg.id);
    try {
      const titleLine = msg.text.split('\n')[0].replace(/[#*`]/g, '').trim().slice(0, 80) || 'Tutor Explanation';
      await onSaveToNotes(titleLine, subject === 'All Subjects' ? 'General' : subject, msg.text, 'chat');
      setToast('Saved to Smart Notes');
      setTimeout(() => setToast(''), 2500);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-10.5rem)] lg:h-[calc(100vh-7.5rem)] min-h-[440px] max-h-[680px] lg:max-h-none bg-white border border-[#e4e7ec] rounded-2xl lg:rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="px-5 py-3.5 border-b border-[#e4e7ec] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">AI Study Chat</h1>
          <p className="text-xs text-slate-500">Ask questions in Hindi, Hinglish, or English</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Language segmented control */}
          <div className="flex items-center p-1 bg-slate-100 rounded-lg" role="group" aria-label="Language">
            {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === lang
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {LANGUAGE_LABELS[lang]}
              </button>
            ))}
          </div>

          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-label="Subject focus"
            className="px-3 py-1.5 text-xs font-medium border border-[#d0d5dd] rounded-lg bg-white text-slate-700"
          >
            <option value="All Subjects">All Subjects</option>
            {SUBJECT_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearMessages}
              title="Clear chat history"
              className="p-1.5 text-slate-500 hover:text-red-600 border border-[#d0d5dd] rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-10 text-center">
            <h2 className="text-xl font-semibold text-slate-900">
              Kya padhna hai aaj?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Type any doubt in Hindi, Hinglish, or English. Every answer can be read aloud or saved straight into your Smart Notes.
            </p>
            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              {STARTERS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="p-3.5 text-sm text-slate-700 bg-[#f6f7f9] hover:bg-blue-50 hover:text-blue-900 border border-[#e4e7ec] rounded-lg transition-colors text-left cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-3xl rounded-xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#f6f7f9] border border-[#e4e7ec] text-slate-900'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                ) : (
                  <>
                    <MarkdownView content={msg.text} />
                    <div className="mt-3 pt-2.5 border-t border-[#e4e7ec] flex items-center gap-4 text-xs text-slate-500">
                      <span>{LANGUAGE_LABELS[msg.language] || 'Hinglish'}</span>
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {speakingId === msg.id ? 'Stop' : 'Listen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSave(msg)}
                        disabled={savingId === msg.id}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        {savingId === msg.id ? 'Saving...' : 'Save to Notes'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#f6f7f9] border border-[#e4e7ec] rounded-xl px-4 py-3 inline-flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Thinking in {LANGUAGE_LABELS[language]}...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Notices */}
      {(error || toast) && (
        <div className="px-5 pb-2">
          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">{error}</p>
          )}
          {toast && (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">{toast}</p>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="px-5 py-3.5 border-t border-[#e4e7ec] bg-white flex items-end gap-3"
      >
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={`Type your question in ${LANGUAGE_LABELS[language]}...`}
          className="flex-1 resize-none px-3.5 py-2.5 text-sm border border-[#d0d5dd] rounded-lg focus:border-blue-600 max-h-32"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}
