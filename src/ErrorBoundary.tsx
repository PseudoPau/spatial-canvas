import { Component, type ErrorInfo, type ReactNode } from 'react';

export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Spatial Canvas rendering failed:', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return <main className="loading" role="alert"><span className="logo-mark">S</span><h1>画布暂时无法显示</h1>
      <p>请重新加载页面；重新加载不会清空保存的资料。</p>
      <button className="primary" onClick={() => window.location.reload()}>重新加载画布</button>
      <details><summary>错误详情</summary><pre>{this.state.error.message}</pre></details>
    </main>;
  }
}
