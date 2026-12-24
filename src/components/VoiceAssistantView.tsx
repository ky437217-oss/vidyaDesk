import { useState, useRef } from 'react';
import { Mic, Square, Volume2, Loader2, BookmarkPlus } from 'lucide-react';
import type { StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS } from '../types/study';
import { sendTutorChat, synthesizeSpeech, transcribeVoice } from '../lib/studyApi';
import { MarkdownView } from './MarkdownView';

interface VoiceTurn {
  id: string;
  question: string;
  answer: string;
  audioUrl?: string;
}

interface VoiceAssistantViewProps {
  defaultLanguage: StudyLanguage;
  onSaveToNotes: (title: string, subject: string, content: string, source: 'voice') => Promise<void>;
  onLogStudy: (subject: string, minutes: number, activityType: 'voice') => Promise<void>;
}

export function VoiceAssistantView({
  defaultLanguage,
  onSaveToNotes,
  onLogStudy,
}: VoiceAssistantViewProps) {
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState<'idle' | 'transcribing' | 'thinking' | 'speaking'>('idle');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const playAudioData = async (audioBase64: string, mimeType: string) => {
    const url = `data:${mimeType};base64,${audioBase64}`;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    await audio.play().catch(() => {});
    return url;
  };

  const processTranscript = async (question: string) => {
    setStatus('thinking');
    const history = turns.slice(-4).flatMap((t) => [
      { role: 'user' as const, text: t.question },
      { role: 'assistant' as const, text: t.answer },
    ]);
    history.push({ role: 'user', text: question });

    const reply = await sendTutorChat({
      messages: history,
      language,
      subject: 'All Subjects',
    });

    let audioUrl: string | undefined;
    if (autoSpeak) {
      setStatus('speaking');
      try {
        const tts = await synthesizeSpeech({ text: reply, language });
        audioUrl = await playAudioData(tts.audioBase64, tts.mimeType);
      } catch {
        // Keep text answer even if audio synthesis has an issue
      }
    }

    setTurns((prev) => [
      { id: `v-${Date.now()}`, question, answer: reply, audioUrl },
      ...prev,
    ]);
    await onLogStudy('General', 5, 'voice');
    setStatus('idle');
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setError('Recording was too short. Hold and speak your question clearly.');
          setStatus('idle');
          return;
        }
        setStatus('transcribing');
        try {
          const dataUrl: string = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read audio recording.'));
            reader.readAsDataURL(blob);
          });
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          const transcript = await transcribeVoice({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            language,
          });
          await processTranscript(transcript);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not process voice input.');
          setStatus('idle');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission denied. Please allow microphone access in your browser.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleSaveTurn = async (turn: VoiceTurn) => {
    await onSaveToNotes(
      turn.question.slice(0, 80),
      'General',
      `**Question:** ${turn.question}\n\n${turn.answer}`,
      'voice'
    );
    setToast('Saved voice Q&A to Smart Notes');
    setTimeout(() => setToast(''), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Voice Assistant</h1>
          <p className="mt-1 text-sm text-slate-600">
            Bolkar questions pucho in Hindi, Hinglish, or English and hear explanations aloud.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) => setAutoSpeak(e.target.checked)}
              className="accent-blue-600"
            />
            Speak replies aloud
          </label>
          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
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
      </div>

      {/* Main Voice Control Stage */}
      <div className="bg-white border border-[#e4e7ec] rounded-2xl p-10 text-center">
        <button
          type="button"
          onClick={recording ? stopRecording : startRecording}
          disabled={status !== 'idle'}
          aria-label={recording ? 'Stop recording' : 'Start speaking'}
          className={`w-24 h-24 rounded-full inline-flex items-center justify-center transition-transform active:scale-95 disabled:opacity-60 cursor-pointer ${
            recording
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          {status !== 'idle' ? (
            <Loader2 className="w-9 h-9 animate-spin" />
          ) : recording ? (
            <Square className="w-8 h-8 fill-current" />
          ) : (
            <Mic className="w-9 h-9" />
          )}
        </button>

        <h2 className="mt-6 text-lg font-semibold text-slate-900">
          {recording
            ? 'Listening... tap to stop and ask'
            : status === 'transcribing'
            ? 'Transcribing your voice...'
            : status === 'thinking'
            ? `Drafting answer in ${LANGUAGE_LABELS[language]}...`
            : status === 'speaking'
            ? 'Preparing spoken explanation...'
            : 'Tap the microphone and ask any doubt'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          Try asking: &ldquo;Ohm&apos;s law kya hota hai simple example ke saath?&rdquo; or &ldquo;Define mitosis in two minutes.&rdquo;
        </p>

        {error && (
          <p className="mt-5 max-w-md mx-auto text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
            {error}
          </p>
        )}
        {toast && (
          <p className="mt-5 max-w-md mx-auto text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
            {toast}
          </p>
        )}
      </div>

      {/* Transcript History */}
      {turns.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">Voice Session History</h3>
          {turns.map((turn) => (
            <div key={turn.id} className="bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-3">
              <p className="text-sm font-semibold text-slate-900">{turn.question}</p>
              <MarkdownView content={turn.answer} />
              <div className="pt-3 border-t border-[#f1f5f9] flex flex-wrap items-center gap-4 text-xs">
                {turn.audioUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (audioRef.current) audioRef.current.pause();
                      const a = new Audio(turn.audioUrl);
                      audioRef.current = a;
                      a.play().catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Replay Audio
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveTurn(turn)}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save to Smart Notes
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
