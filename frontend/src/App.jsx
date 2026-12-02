import React, { useState, useEffect, Suspense } from 'react';
import {
  Layers,
  Activity,
  AlertTriangle,
  ShieldCheck,
  Users,
  Sliders,
  Menu,
  X,
  Radio,
  Compass,
  Camera,
  CheckCircle2,
} from 'lucide-react';
import fleetStore from './services/fleetStore';
import visionEngine from './services/vision/visionEngine';
import FleetOverviewView from './views/FleetOverviewView';
import LiveMonitoringView from './views/LiveMonitoringView';
import EventsView from './views/EventsView';
import BlackboxView from './views/BlackboxView';
import DriversView from './views/DriversView';
import SettingsView from './views/SettingsView';
import DemoChecklistModal from './components/DemoChecklistModal';
import ErrorBoundary from './components/ErrorBoundary';
import BrandedLoadingScreen from './components/BrandedLoadingScreen';

export default function App() {
  // Navigation State (6 Pages per specification)
  const [activePage, setActivePage] = useState(() => {
    const hash = window.location.hash.toLowerCase();
    if (hash.includes('monitor') || hash.includes('live')) return 'MONITOR';
    if (hash.includes('events')) return 'EVENTS';
    if (hash.includes('blackbox')) return 'BLACKBOX';
    if (hash.includes('drivers')) return 'DRIVERS';
    if (hash.includes('settings')) return 'SETTINGS';
    return 'FLEET';
  });

  // Selected Active Bus for Cross-Page Deep Linking
  const [activeBusReg, setActiveBusReg] = useState('JK02-1234');

  // Mobile Sidebar Drawer
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Presenter Checklist Modal (Toggled by "D" keypress)
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);

  // Single Source of Truth Snapshot
  const [snapshot, setSnapshot] = useState(() => fleetStore.getSnapshot());
  const [isCameraLive, setIsCameraLive] = useState(() => !!visionEngine.getActiveStream());

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'd' || e.key === 'D') {
        setIsChecklistOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const unsubscribe = fleetStore.subscribe((newSnapshot) => {
      setSnapshot(newSnapshot);
    });
    const unsubVision = visionEngine.on('statusChange', (s) => {
      setIsCameraLive(s?.isWebcam === true && s?.streamActive === true);
    });
    return () => {
      unsubscribe();
      unsubVision();
    };
  }, []);

  // Synchronize hash routing
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash.includes('monitor') || hash.includes('live')) setActivePage('MONITOR');
      else if (hash.includes('events')) setActivePage('EVENTS');
      else if (hash.includes('blackbox')) setActivePage('BLACKBOX');
      else if (hash.includes('drivers')) setActivePage('DRIVERS');
      else if (hash.includes('settings')) setActivePage('SETTINGS');
      else if (hash.includes('fleet')) setActivePage('FLEET');
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const navigateTo = (page, busReg = null) => {
    setActivePage(page);
    if (busReg) setActiveBusReg(busReg);
    window.location.hash = page.toLowerCase();
    setSidebarOpen(false);
  };

  // 6 Nav Links per specification
  const navLinks = [
    { id: 'FLEET', label: 'Fleet Overview', icon: Layers },
    { id: 'MONITOR', label: 'Live Monitoring', icon: Activity },
    { id: 'EVENTS', label: 'Events', icon: AlertTriangle },
    { id: 'BLACKBOX', label: 'Blackbox', icon: ShieldCheck },
    { id: 'DRIVERS', label: 'Drivers', icon: Users },
    { id: 'SETTINGS', label: 'Settings & API', icon: Sliders },
  ];

  return (
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: 'var(--cvs-bg)' }}>
      {/* SIDEBAR (6 Links) */}
      <aside
        style={{
          width: '240px',
          backgroundColor: '#FFFFFF',
          borderRight: '1px solid var(--cvs-border)',
          display: 'flex',
          flexDirection: 'column',
          position: 'fixed',
          top: 0,
          bottom: 0,
          left: 0,
          zIndex: 100,
          transform: sidebarOpen ? 'translateX(0)' : 'translateX(0)',
          transition: 'transform 0.2s ease',
        }}
        className="sidebar-desktop"
      >
        {/* Brand Header */}
        <div style={{ padding: '20px 18px', borderBottom: '1px solid var(--cvs-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: 'var(--cvs-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontWeight: 800, fontSize: '0.9rem' }}>
              S
            </div>
            <div>
              <h1 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-primary)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                Safar Setu
              </h1>
              <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                Vehicle Safety System
              </span>
            </div>
          </div>
        </div>

        {/* 6 Navigation Links */}
        <nav style={{ padding: '14px 10px', display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
          {navLinks.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '0.80rem',
                  fontWeight: isActive ? 700 : 500,
                  backgroundColor: isActive ? 'var(--cvs-primary-light)' : 'transparent',
                  color: isActive ? 'var(--cvs-primary)' : 'var(--cvs-text-secondary)',
                  transition: 'all 0.15s ease',
                  width: '100%',
                }}
              >
                <Icon size={16} style={{ color: isActive ? 'var(--cvs-primary)' : 'var(--cvs-text-muted)' }} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* User Role Card: ONE User Type = Bus Owner (Secondary User) */}
        <div style={{ padding: '14px', borderTop: '1px solid var(--cvs-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'var(--cvs-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontWeight: 700, fontSize: '0.75rem' }}>
              BO
            </div>
            <div style={{ overflow: 'hidden' }}>
              <strong style={{ fontSize: '0.76rem', color: 'var(--cvs-text-primary)', display: 'block', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Bus Owner
              </strong>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>
                Secondary User (Fleet Hub)
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsChecklistOpen((prev) => !prev)}
            className="btn btn-secondary"
            style={{ width: '100%', fontSize: '0.72rem', padding: '6px 10px', justifyContent: 'center', gap: '6px' }}
            title="Press 'D' key anywhere to toggle presenter checklist"
          >
            <span>Presenter Checklist</span>
            <kbd style={{ backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)', borderRadius: '3px', padding: '1px 5px', fontSize: '0.65rem', fontWeight: 700 }}>D</kbd>
          </button>
        </div>
      </aside>

      {/* MAIN LAYOUT WRAPPER */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', marginLeft: '240px', minWidth: 0 }}>
        {/* TOP BAR */}
        <header
          style={{
            height: '56px',
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid var(--cvs-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 24px',
            position: 'sticky',
            top: 0,
            zIndex: 90,
          }}
        >
          {/* Left: Mobile Toggle (Visible on small screens only) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="btn btn-ghost"
              style={{ display: 'none', padding: '6px' }}
            >
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          {/* Right: Top Bar Header Chips (Online, GPS, Camera) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Online Chip */}
            <span className="cvs-badge cvs-badge-green">
              <span className="cvs-badge-dot" />
              Online
            </span>

            {/* GPS Chip: "GPS: Live" when position source is LIVE, "GPS: Simulated" when SIMULATED */}
            <span className={`cvs-badge ${snapshot?.positionSource === 'LIVE' ? 'cvs-badge-green' : 'cvs-badge-amber'}`}>
              <span className="cvs-badge-dot" />
              {snapshot?.positionSource === 'LIVE' ? 'GPS: Live' : 'GPS: Simulated'}
            </span>

            {/* Camera Chip: "Camera: Live" only while a webcam stream is active */}
            <span className={`cvs-badge ${isCameraLive ? 'cvs-badge-green' : 'cvs-badge-amber'}`}>
              <span className="cvs-badge-dot" />
              {isCameraLive ? 'Camera: Live' : 'Camera: Demo'}
            </span>
          </div>
        </header>

        {/* MAIN CONTENT AREA */}
        <main style={{ padding: '24px', flex: 1, maxWidth: '1440px', width: '100%', margin: '0 auto' }}>
          <ErrorBoundary onReset={() => setActivePage('FLEET')}>
            <Suspense fallback={<BrandedLoadingScreen message="Loading Dashboard View..." />}>
              {activePage === 'FLEET' && (
                <FleetOverviewView
                  snapshot={snapshot}
                  onNavigateToLive={(reg) => navigateTo('MONITOR', reg)}
                  onSelectBus={(reg) => setActiveBusReg(reg)}
                />
              )}

              {activePage === 'MONITOR' && (
                <LiveMonitoringView
                  snapshot={snapshot}
                  activeBusReg={activeBusReg}
                  onSelectBus={(reg) => setActiveBusReg(reg)}
                />
              )}

              {activePage === 'EVENTS' && (
                <EventsView
                  snapshot={snapshot}
                />
              )}

              {activePage === 'BLACKBOX' && (
                <BlackboxView
                  snapshot={snapshot}
                  activeBusReg={activeBusReg}
                  onSelectBus={(reg) => setActiveBusReg(reg)}
                />
              )}

              {activePage === 'DRIVERS' && (
                <DriversView
                  snapshot={snapshot}
                  onNavigateToLive={(reg) => navigateTo('MONITOR', reg)}
                />
              )}

              {activePage === 'SETTINGS' && (
                <SettingsView
                  snapshot={snapshot}
                />
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Presenter Demo Checklist (Toggled by "D" key) */}
      <DemoChecklistModal
        isOpen={isChecklistOpen}
        onClose={() => setIsChecklistOpen(false)}
      />
    </div>
  );
}
