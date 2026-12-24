import { useState } from 'react';
import { BookOpen, FileText, Calculator, NotebookPen, Calendar, BrainCircuit, Mic, BarChart3 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

const FEATURES = [
  { icon: BookOpen, title: 'Multilingual Tutor', desc: 'Ask doubts in Hindi, Hinglish, or English with clear reasoning.' },
  { icon: FileText, title: 'PDF Reader', desc: 'Upload chapters and ask grounded questions or extract summaries.' },
  { icon: Calculator, title: 'Homework Solver', desc: 'Type a question or upload a photo for step-by-step explanations.' },
  { icon: NotebookPen, title: 'Smart Notes', desc: 'Turn messy lecture text into organized outlines and flashcards.' },
  { icon: Calendar, title: 'Study Planner', desc: 'Build daily timetables, track tasks, and set study reminders.' },
  { icon: BrainCircuit, title: 'Quiz Generator', desc: 'Practice MCQs, True/False, and short answers by chapter.' },
  { icon: Mic, title: 'Voice Assistant', desc: 'Speak questions hands-free and listen to spoken explanations.' },
  { icon: BarChart3, title: 'Progress Dashboard', desc: 'Monitor streaks, study minutes, quiz accuracy, and weak topics.' },
];

export function AuthLanding() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setSigningIn(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled or blocked.';
      setError(msg.includes('popup-closed') ? 'Sign-in window was closed before completing.' : msg);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
      {/* Top Bar Contract: Brand — Quiet nav links — 1 primary CTA */}
      <header className="w-full bg-white border-b border-[#e4e7ec]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            VidyaDesk
          </a>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#tools" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Study Tools</a>
            <a href="#languages" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Languages</a>
            <a href="#progress" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">Progress</a>
          </nav>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-blue-700">Personal Study &amp; Productivity Studio</p>
            <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              One calm desk for every chapter, doubt, and exam.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Study naturally in Hindi, Hinglish, or English. Upload PDFs, solve homework step by step,
              organize smart notes with flashcards, plan your daily timetable, and track every quiz score
              in one synced workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>
              <span className="text-sm text-slate-500">
                Cloud-synced notes, timetable &amp; progress
              </span>
            </div>

            {error && (
              <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {error}
              </p>
            )}

            <div id="languages" className="mt-10 pt-6 border-t border-[#e4e7ec] flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
              <span>Hindi</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Hinglish</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>English</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>Maths, Science &amp; Humanities</span>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#e4e7ec] bg-slate-200 min-h-[340px]">
            <img
              src="/src/assets/images/vidyadesk_hero_study_1798109940533.jpg"
              alt="Sunlit modern study desk with open notebook, fountain pen, laptop, and stacked textbooks"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Clean 8-tool overview grid */}
        <section id="tools" className="mt-20 pt-12 border-t border-[#e4e7ec]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Eight tools built for daily study
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600">
                Everything connects together — save chat explanations into Smart Notes, or turn a chapter into a timed quiz.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-[#e4e7ec] rounded-xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-4">
                      <Icon className="w-4.5 h-4.5" strokeWidth={1.75} />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom calm note */}
        <section id="progress" className="mt-16 pt-10 border-t border-[#e4e7ec] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Private to your student account</h3>
            <p className="mt-1 text-sm text-slate-600">
              Your notes, timetable tasks, quiz attempts, and chat history stay strictly isolated under your verified Google sign-in.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-5 py-2.5 text-sm font-semibold text-slate-900 bg-white border border-[#d0d5dd] rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Studying
          </button>
        </section>
      </main>

      <footer className="border-t border-[#e4e7ec] bg-white py-6">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between text-xs text-slate-500">
          <span>VidyaDesk</span>
          <span>Personal Study &amp; Productivity Studio</span>
        </div>
      </footer>
    </div>
  );
}
