import React from 'react';
import { RotateCcw } from 'lucide-react';
import { getT } from '../../i18n';
import { MAC_WIDGET_RADIUS_CLASS } from '../widgets/widgetTheme';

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
      const t = getT();
      return (
        <div
          style={{ containerType: 'size' }}
          className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} bg-[#202328]/90 text-white/80 select-none overflow-hidden`}
        >
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
            <span className="text-[clamp(11px,7cqmin,13.5px)] font-medium">{t.widgetErrorTitle}</span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={this.handleReset}
              className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1 text-[clamp(10px,6cqmin,12px)] text-white transition cursor-pointer"
            >
              <RotateCcw className="h-[13px] w-[13px]" />
              <span>{t.widgetErrorRetry}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
