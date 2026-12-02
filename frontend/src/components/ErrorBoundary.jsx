import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import fleetStore from '../services/fleetStore';

/**
 * React Error Boundary for Safar Setu Dashboard
 * Catches runtime JavaScript errors in child components and displays a clean
 * recovery card with action buttons instead of crashing to a blank screen.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error('[ErrorBoundary] Uncaught component error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  handleReload = () => {
    try {
      fleetStore.resetToInitialState();
    } catch (e) {
      console.warn('Reset error:', e);
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || String(this.state.error || 'Unknown runtime error');

      return (
        <div
          style={{
            padding: '32px 24px',
            maxWidth: '680px',
            margin: '40px auto',
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            border: '1px solid #FECACA',
            boxShadow: '0 8px 30px rgba(0,0,0,0.08)',
            fontFamily: 'Inter, sans-serif',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '16px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                backgroundColor: '#FEE2E2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={22} style={{ color: '#DC2626' }} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#991B1B' }}>
                View Encountered a Runtime Error
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748B' }}>
                Safar Setu recovered safely without crashing the dashboard shell.
              </p>
            </div>
          </div>

          <div
            style={{
              padding: '12px 14px',
              borderRadius: '6px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FCA5A5',
              fontFamily: 'monospace',
              fontSize: '0.78rem',
              color: '#991B1B',
              overflowX: 'auto',
              marginBottom: '20px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {errorMsg}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleReset}
              className="btn btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                fontSize: '0.82rem',
                fontWeight: 700,
                backgroundColor: '#15803D',
                color: '#FFFFFF',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} />
              <span>Retry This View</span>
            </button>

            <button
              type="button"
              onClick={this.handleReload}
              className="btn btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                fontSize: '0.82rem',
                fontWeight: 700,
                backgroundColor: '#F1F5F9',
                color: '#334155',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                cursor: 'pointer',
              }}
            >
              <span>Reload View / Reset Demo</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
