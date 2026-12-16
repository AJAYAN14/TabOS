import React from 'react';
import { RotateCcw } from 'lucide-react';

interface WidgetErrorBoundaryProps {
  resetKey?: string;
  children: React.ReactNode;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
}

export class WidgetErrorBoundary extends React.Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  state: WidgetErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[TabOS] Widget render error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: WidgetErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleReset = (e: React.MouseEvent) => {
    e.stopPropagation();
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-[3vmin] bg-[#202328]/90 p-3 text-center text-white/80 select-none">
          <span className="text-[1.35vmin] font-medium">组件加载异常</span>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={this.handleReset}
            className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1 text-[1.2vmin] text-white transition cursor-pointer"
          >
            <RotateCcw className="h-[1.3vmin] w-[1.3vmin]" />
            <span>重试</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
