import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('VidyaDesk caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while loading this view.';
      if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendly = 'Your session needs to refresh permissions. Please sign out and sign back in.';
      } else if (this.state.errorMessage.includes('Quota exceeded')) {
        friendly = 'Daily database quota reached. It resets at midnight Pacific time.';
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] p-6">
          <div className="max-w-md w-full bg-white border border-[#e4e7ec] rounded-xl p-6">
            <h2 className="text-lg font-semibold text-slate-900">Unable to display view</h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Reload VidyaDesk
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
