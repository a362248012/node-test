import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** 全局错误边界：不显示堆栈、路径或令牌等敏感信息。 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // 不向控制台输出可能包含业务数据的错误详情；仅记录发生未捕获渲染错误。
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fullscreen-state" role="alert">
          <div className="fullscreen-state__card">
            <h1>页面出现异常</h1>
            <p>系统未能完成本次页面渲染，请刷新或返回首页重试。为保护数据安全，未展示错误详情。</p>
            <div className="fullscreen-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
                刷新页面
              </button>
              <a className="btn btn--secondary" href="#/">
                返回首页
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
