import React, { useState, useEffect } from 'react';
import {
  Shield,
  Smartphone,
  Users,
  LayoutDashboard,
  MapPin,
  FileText,
  Settings,
  Bell,
  Search,
  Menu,
  X,
  ChevronDown,
  Activity,
  CheckCircle2,
  Calendar,
  Layers,
  Sparkles,
} from 'lucide-react';

import DriverMobileView from './views/DriverMobileView';
import PassengerMobileView from './views/PassengerMobileView';
import AdminDashboardView from './views/AdminDashboardView';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="cvs-card" style={{ padding: '24px', textAlign: 'center', margin: '20px auto', maxWidth: '600px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#c0392b', marginBottom: '8px' }}>
            View Display Notice
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--cvs-text-secondary)', marginBottom: '14px' }}>
            {this.state.error?.message || 'A temporary rendering error occurred.'}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="btn btn-primary"
            style={{ padding: '8px 16px', fontSize: '0.8rem' }}
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  // Navigation Modules: 'DRIVER' | 'PASSENGER' | 'ADMIN' | 'MAP' | 'REPORTS' | 'SETTINGS'
  const [activeModule, setActiveModule] = useState('DRIVER');

  // Shared active vehicle
  const [selectedVehicle, setSelectedVehicle] = useState('JK02-1234');

  // Mobile sidebar drawer open/close
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Backend Health State
  const [backendStatus, setBackendStatus] = useState('CHECKING'); // 'CONNECTED' | 'OFFLINE'
  const [healthData, setHealthData] = useState(null);

  // Search input state
  const [searchQuery, setSearchQuery] = useState('');

  // Check Backend Health
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          const data = await res.json();
          setBackendStatus('CONNECTED');
          setHealthData(data);
        } else {
          setBackendStatus('OFFLINE');
        }
      } catch (e) {
        setBackendStatus('OFFLINE');
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 8000);
    return () => clearInterval(interval);
  }, []);

  // Close mobile sidebar on navigation
  const handleNavClick = (mod) => {
    setActiveModule(mod);
    setSidebarOpen(false);
  };

  // Nav Items Definition matching reference image
  const navItems = [
    { id: 'DRIVER', label: 'Driver Cockpit', icon: Calendar },
    { id: 'PASSENGER', label: 'Passenger App', icon: Users },
    { id: 'ADMIN', label: 'Fleet Console', icon: LayoutDashboard },
    { id: 'MAP', label: 'Live Map', icon: MapPin },
    { id: 'REPORTS', label: 'Reports', icon: FileText },
    { id: 'SETTINGS', label: 'Settings', icon: Settings },
  ];

  // Header Title & Subtitle mapping
  const getHeaderInfo = () => {
    switch (activeModule) {
      case 'DRIVER':
        return {
          title: 'Driver Cockpit',
          subtitle: 'Real-time safety, guidance and performance insights',
          user: { initials: 'RK', name: 'Ramesh Kumar', role: 'Driver' },
        };
      case 'PASSENGER':
        return {
          title: 'Passenger App',
          subtitle: 'Track • Stay Informed • Travel Safer',
          user: { initials: 'GS', name: 'Gheersy Sharma', role: 'Passenger' },
        };
      case 'ADMIN':
      case 'MAP':
      case 'REPORTS':
      case 'SETTINGS':
      default:
        return {
          title: 'Fleet Console',
          subtitle: 'Fleet Oversight • Safety • Compliance',
          user: { initials: 'AD', name: 'Admin', role: 'Fleet Manager' },
        };
    }
  };

  const headerInfo = getHeaderInfo();

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', background: 'var(--cvs-bg-primary)', color: 'var(--cvs-text-primary)' }}>
      {/* ====================================================================
          LEFT SIDEBAR (Persistent on Desktop, Drawer on Mobile)
          ==================================================================== */}
      {/* Mobile Backdrop overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(3px)',
            zIndex: 40,
          }}
          className="md:hidden"
        />
      )}

      <aside
        style={{
          width: '240px',
          backgroundColor: 'var(--cvs-sidebar-bg)',
          color: 'var(--cvs-sidebar-text)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '20px 14px',
          flexShrink: 0,
          transition: 'transform 0.25s ease',
          zIndex: 50,
        }}
        className={`fixed inset-y-0 left-0 md:static md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top: Logo & Platform Identity */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', paddingLeft: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #c05634, #8b3c22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(192, 86, 52, 0.35)',
                }}
              >
                <Shield size={20} style={{ color: '#ffffff' }} />
              </div>
              <div>
                <h1 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em', lineHeight: 1.2 }}>
                  CVS Fleet Safety
                </h1>
                <p style={{ fontSize: '0.62rem', color: 'var(--cvs-sidebar-text-muted)', marginTop: '2px' }}>
                  Commercial Transport AI
                </p>
              </div>
            </div>

            {/* Mobile Close Button */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--cvs-sidebar-text-muted)',
                cursor: 'pointer',
                padding: '4px',
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Navigation Links */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id || (item.id === 'ADMIN' && (activeModule === 'MAP' || activeModule === 'REPORTS' || activeModule === 'SETTINGS'));
              const isPill = activeModule === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: isPill ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.18s ease',
                    backgroundColor: isPill ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: isPill ? '#ffffff' : 'var(--cvs-sidebar-text)',
                    boxShadow: isPill ? '0 2px 8px rgba(192, 86, 52, 0.35)' : 'none',
                  }}
                  onMouseEnter={(e) => {
                    if (!isPill) e.currentTarget.style.backgroundColor = 'var(--cvs-sidebar-elevated)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isPill) e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  <Icon size={18} style={{ color: isPill ? '#ffffff' : '#9bb09e' }} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom: System Status Card */}
        <div
          style={{
            backgroundColor: '#142419',
            borderRadius: '14px',
            padding: '12px 14px',
            border: '1px solid #233b2a',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: backendStatus === 'CONNECTED' ? '#4ade80' : '#f87171',
                boxShadow: backendStatus === 'CONNECTED' ? '0 0 6px #4ade80' : 'none',
              }}
            />
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#ffffff' }}>
              {backendStatus === 'CONNECTED' ? 'System Online' : 'System Offline'}
            </span>
          </div>
          <p style={{ fontSize: '0.67rem', color: 'var(--cvs-sidebar-text-muted)' }}>
            {backendStatus === 'CONNECTED' ? 'All systems operational' : 'Reconnecting cloud gateway…'}
          </p>
        </div>
      </aside>

      {/* ====================================================================
          RIGHT MAIN CONTENT AREA
          ==================================================================== */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflowY: 'auto' }}>
        {/* Top Header Bar */}
        <header
          style={{
            backgroundColor: '#ffffff',
            borderBottom: '1px solid var(--cvs-border)',
            padding: '12px 24px',
            position: 'sticky',
            top: 0,
            zIndex: 30,
            boxShadow: 'var(--cvs-shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
            {/* Left: Mobile Hamburger & Page Title */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <button
                onClick={() => setSidebarOpen(true)}
                className="md:hidden"
                style={{
                  background: 'transparent',
                  border: '1px solid var(--cvs-border)',
                  borderRadius: '8px',
                  padding: '6px',
                  cursor: 'pointer',
                  color: 'var(--cvs-text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                aria-label="Open Navigation Menu"
              >
                <Menu size={20} />
              </button>

              <div>
                <h2 style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--cvs-text-primary)', lineHeight: 1.2 }}>
                  {headerInfo.title}
                </h2>
                <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  {headerInfo.subtitle}
                </p>
              </div>
            </div>

            {/* Right: Search, Notifications & User Avatar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              {/* Search input pill */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                  borderRadius: '100px',
                  padding: '6px 14px',
                  minWidth: '220px',
                }}
                className="hidden sm:flex"
              >
                <Search size={14} style={{ color: 'var(--cvs-text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search driver, vehicle, more..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    fontSize: '0.78rem',
                    color: 'var(--cvs-text-primary)',
                    width: '100%',
                  }}
                />
              </div>

              {/* Notification Bell with Badge */}
              <div style={{ position: 'relative', cursor: 'pointer' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--cvs-bg-elevated)',
                    border: '1px solid var(--cvs-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--cvs-text-secondary)',
                  }}
                >
                  <Bell size={16} />
                </div>
                <span
                  style={{
                    position: 'absolute',
                    top: '-2px',
                    right: '-2px',
                    backgroundColor: 'var(--cvs-accent-terracotta)',
                    color: '#ffffff',
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '2px solid #ffffff',
                  }}
                >
                  2
                </span>
              </div>

              {/* User Profile Pill */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '4px 10px 4px 6px',
                  borderRadius: '100px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    backgroundColor: '#a35032',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  {headerInfo.user.initials}
                </div>
                <div className="hidden sm:block" style={{ textAlign: 'left', lineHeight: 1.15 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                    {headerInfo.user.name}
                  </div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                    {headerInfo.user.role}
                  </div>
                </div>
                <ChevronDown size={14} style={{ color: 'var(--cvs-text-muted)' }} />
              </div>
            </div>
          </div>
        </header>

        {/* ====================================================================
            Active View Body
            ==================================================================== */}
        <main style={{ flex: 1, padding: '20px 24px', maxWidth: '1440px', width: '100%', margin: '0 auto' }}>
          <ErrorBoundary key={activeModule}>
            {activeModule === 'DRIVER' && (
              <DriverMobileView
                selectedVehicle={selectedVehicle}
                onVehicleChange={setSelectedVehicle}
              />
            )}

            {activeModule === 'PASSENGER' && (
              <PassengerMobileView
                selectedVehicle={selectedVehicle}
                onVehicleChange={setSelectedVehicle}
              />
            )}

            {(activeModule === 'ADMIN' || activeModule === 'MAP' || activeModule === 'REPORTS' || activeModule === 'SETTINGS') && (
              <AdminDashboardView
                selectedVehicle={selectedVehicle}
                initialTab={activeModule === 'MAP' ? 'MAP' : activeModule === 'REPORTS' ? 'REPORTS' : activeModule === 'SETTINGS' ? 'VERIFY' : 'FLEET'}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
