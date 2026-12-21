import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('JRCC ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = 'Something went wrong loading this view. Please reload and try again.';
    if (this.state.message.toLowerCase().includes('quota exceeded')) {
      friendly = 'Daily database quota exceeded. Please try again after midnight Pacific.';
    } else if (this.state.message.toLowerCase().includes('permission')) {
      friendly = 'Access denied. Please sign in with an authorized admin account.';
    }

    return (
      <div className="min-h-screen bg-cream-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-forest-800/12 rounded-3xl p-6 shadow-soft text-center space-y-4">
          <h1 className="font-display font-extrabold text-2xl text-forest-950">Unable to Display View</h1>
          <p className="text-sm text-forest-900/75 leading-relaxed">{friendly}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="tap-target px-6 py-2.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-cream-50 text-sm font-extrabold transition cursor-pointer"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
