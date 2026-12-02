import React from 'react';

/**
 * Branded Centered Loading Screen for Safar Setu
 * Renders during initial data load, code-splitting suspense, and view transitions.
 */
export default function BrandedLoadingScreen({ message = 'Initializing Edge AI & Telemetry...' }) {
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        color: '#1E293B',
        padding: '32px 24px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          maxWidth: '420px',
        }}
      >
        {/* Safar Setu Shield / Bus Emblem Icon */}
        <div
          style={{
            width: '68px',
            height: '68px',
            borderRadius: '18px',
            background: 'linear-gradient(135deg, #15803D 0%, #166534 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 25px -5px rgba(21, 128, 61, 0.35)',
            marginBottom: '18px',
          }}
        >
          <svg
            width="38"
            height="38"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M8 11h8" />
            <path d="M8 15h8" />
            <circle cx="9" cy="15" r="1" />
            <circle cx="15" cy="15" r="1" />
          </svg>
        </div>

        {/* Project Title & Subtitle */}
        <h2
          style={{
            margin: '0 0 4px 0',
            fontSize: '1.5rem',
            fontWeight: 800,
            color: '#0F172A',
            letterSpacing: '-0.02em',
          }}
        >
          Safar Setu
        </h2>
        <p
          style={{
            margin: '0 0 24px 0',
            fontSize: '0.84rem',
            fontWeight: 500,
            color: '#64748B',
          }}
        >
          Commercial Vehicle Safety System
        </p>

        {/* Subtle Animated Spinner & Status Text */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              border: '3px solid rgba(21, 128, 61, 0.2)',
              borderTopColor: '#15803D',
              borderRadius: '50%',
              animation: 'cvsSpin 0.9s linear infinite',
            }}
          />
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#15803D',
              letterSpacing: '0.02em',
            }}
          >
            {message}
          </span>
        </div>
      </div>
      <style>{`@keyframes cvsSpin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
