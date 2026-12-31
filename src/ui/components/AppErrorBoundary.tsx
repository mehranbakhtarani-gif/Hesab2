import React from 'react';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  onRetry?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string;
}

export function isDynamicImportError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \d+ failed/i.test(
    msg
  );
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const chunkErr = isDynamicImportError(error);
    return {
      hasError: true,
      isChunkError: chunkErr,
      message: error instanceof Error ? error.message : 'خطای غیرمنتظره در بارگذاری صفحه رخ داد.',
    };
  }

  componentDidCatch(error: unknown) {
    if (import.meta.env.DEV) {
      console.error('[AppErrorBoundary]', error);
    }
  }

  private handleRetry = () => {
    this.props.onRetry?.();
    this.setState({ hasError: false, isChunkError: false, message: '' });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        role="alert"
        className="min-h-[100dvh] w-full flex items-center justify-center p-4 bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface"
      >
        <div className="w-full max-w-md rounded-3xl p-6 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl text-center space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-[16px] font-black leading-snug">
              {this.state.isChunkError
                ? 'اختلال موقت در بارگذاری فضای کار'
                : 'بروز خطا در نمایش صفحه'}
            </h1>
            <p className="text-[12.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {this.state.isChunkError
                ? 'ارتباط با سرور هنگام دریافت یکی از بخش‌های برنامه قطع شد. با تلاش مجدد یا بارگذاری دوباره، برنامه باز می‌شود.'
                : 'برای ادامه‌ی کار می‌توانید دوباره تلاش کنید یا صفحه را بارگذاری مجدد نمایید.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="bh-btn-primary px-4 py-2 rounded-xl text-[12.5px] font-bold cursor-pointer"
            >
              تلاش مجدد
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container text-[12.5px] font-semibold cursor-pointer"
            >
              بارگذاری مجدد
            </button>
          </div>
        </div>
      </div>
    );
  }
}
