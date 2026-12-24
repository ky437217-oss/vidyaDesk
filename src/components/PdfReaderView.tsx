import { useState, useRef } from 'react';
import { Upload, FileText, Send, BookmarkPlus, Loader2, X, BrainCircuit } from 'lucide-react';
import type { StudyLanguage } from '../types/study';
import { LANGUAGE_LABELS } from '../types/study';
import { askPdfQuestion } from '../lib/studyApi';
import { MarkdownView } from './MarkdownView';

interface PdfTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface PdfReaderViewProps {
  defaultLanguage: StudyLanguage;
  onSaveToNotes: (title: string, subject: string, content: string, source: 'pdf') => Promise<void>;
  onStartQuizFromText: (topic: string, sourceText: string) => void;
  onLogStudy: (subject: string, minutes: number, activityType: 'pdf') => Promise<void>;
}

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export function PdfReaderView({
  defaultLanguage,
  onSaveToNotes,
  onStartQuizFromText,
  onLogStudy,
}: PdfReaderViewProps) {
  const [language, setLanguage] = useState<StudyLanguage>(defaultLanguage);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [pdfBase64, setPdfBase64] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<PdfTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    setError('');
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please upload a PDF file (.pdf).');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError('PDF is larger than 10 MB. Please upload a smaller chapter file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objUrl = URL.createObjectURL(file);
    setPreviewUrl(objUrl);
    setFileName(file.name);
    setFileSize(file.size);
    setTurns([]);

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setPdfBase64(base64);
    };
    reader.onerror = () => setError('Failed to read the PDF file.');
    reader.readAsDataURL(file);
  };

  const clearPdf = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setPdfBase64('');
    setFileName('');
    setFileSize(0);
    setTurns([]);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runPdfAction = async (action: 'qa' | 'summary' | 'key_points' | 'flashcards', customLabel?: string) => {
    if (!pdfBase64 || loading) return;
    const userPrompt = action === 'qa' ? question.trim() : customLabel || action;
    if (action === 'qa' && !userPrompt) return;

    setError('');
    setLoading(true);
    const userTurnId = `u-${Date.now()}`;
    setTurns((prev) => [...prev, { id: userTurnId, role: 'user', text: userPrompt }]);
    if (action === 'qa') setQuestion('');

    try {
      const reply = await askPdfQuestion({
        pdfBase64,
        fileName,
        action,
        question: action === 'qa' ? userPrompt : undefined,
        language,
      });
      setTurns((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: reply }]);
      await onLogStudy('General', 8, 'pdf');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze this PDF.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNote = async (text: string) => {
    const cleanTitle = `${fileName.replace(/\.pdf$/i, '') || 'PDF Notes'}`.slice(0, 120);
    await onSaveToNotes(cleanTitle, 'General', text, 'pdf');
    setToast('Saved PDF answer to Smart Notes');
    setTimeout(() => setToast(''), 2500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">PDF Reader</h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload a chapter PDF, preview it side by side, and ask grounded questions.
          </p>
        </div>

        <div className="flex items-center p-1 bg-slate-100 rounded-lg self-start" role="group" aria-label="Language">
          {(['hinglish', 'hindi', 'english'] as StudyLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                language === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>
      </div>

      {!pdfBase64 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileChange(e.dataTransfer.files?.[0] ?? null);
          }}
          className="bg-white border-2 border-dashed border-[#d0d5dd] rounded-2xl p-12 text-center hover:border-blue-400 transition-colors"
        >
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto mb-4">
            <Upload className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Upload your chapter or notes PDF</h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Drag and drop a PDF file (up to 10 MB), or browse from your device. Questions are answered directly from the document.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
          >
            Choose PDF File
          </button>
          {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Pane: PDF Preview */}
          <div className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden flex flex-col min-h-[580px]">
            <div className="px-4 py-3 border-b border-[#e4e7ec] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{fileName}</p>
                  <p className="text-xs text-slate-500 tabular-nums">{(fileSize / (1024 * 1024)).toFixed(2)} MB</p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearPdf}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                title="Remove PDF"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              src={previewUrl}
              title={fileName}
              className="flex-1 w-full bg-slate-100"
            />
          </div>

          {/* Right Pane: Grounded Q&A */}
          <div className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl flex flex-col h-[580px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e4e7ec] flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => runPdfAction('summary', 'Summarize this chapter')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Summary
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => runPdfAction('key_points', 'Extract key definitions and formulas')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Key Points
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => runPdfAction('flashcards', 'Generate flashcards from this PDF')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Flashcards
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {turns.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  Use the quick actions above or ask any specific question from <span className="font-medium text-slate-700">{fileName}</span>.
                </div>
              ) : (
                turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-xl px-4 py-3 ${
                      turn.role === 'user'
                        ? 'bg-blue-600 text-white ml-8'
                        : 'bg-[#f6f7f9] border border-[#e4e7ec] mr-4'
                    }`}
                  >
                    {turn.role === 'user' ? (
                      <p className="text-sm">{turn.text}</p>
                    ) : (
                      <>
                        <MarkdownView content={turn.text} />
                        <div className="mt-3 pt-2 border-t border-[#e4e7ec] flex flex-wrap items-center gap-4 text-xs">
                          <button
                            type="button"
                            onClick={() => handleSaveNote(turn.text)}
                            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            Save to Notes
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartQuizFromText(fileName.replace(/\.pdf$/i, ''), turn.text)}
                            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                          >
                            <BrainCircuit className="w-3.5 h-3.5" />
                            Quiz from this
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}

              {loading && (
                <div className="inline-flex items-center gap-2 text-sm text-slate-600 bg-[#f6f7f9] border border-[#e4e7ec] rounded-xl px-4 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  Reading PDF and drafting answer...
                </div>
              )}
            </div>

            {(error || toast) && (
              <div className="px-4 pb-2">
                {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
                {toast && <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{toast}</p>}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runPdfAction('qa');
              }}
              className="p-3.5 border-t border-[#e4e7ec] flex items-center gap-2.5"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about this PDF..."
                className="flex-1 px-3.5 py-2 text-sm border border-[#d0d5dd] rounded-lg"
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Ask
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
