import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  AlertTriangle,
  Truck,
  Plus,
  UserPlus,
  Check,
  ExternalLink,
  Info,
  Clock,
  Car,
  CheckCheck,
  Radio,
  Filter,
  UserCheck,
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

  // Available vehicles & drivers in fleet
  const [availableVehicles, setAvailableVehicles] = useState(['JK02-1234', 'JK01-5678', 'JK14-9988']);
  const [availableDrivers, setAvailableDrivers] = useState([
    { id: 1, name: 'Ramesh Kumar', license: 'DL-02-2018-9843' },
    { id: 2, name: 'Tariq Ahmed', license: 'DL-01-2015-4512' },
    { id: 3, name: 'Sunita Devi', license: 'DL-14-2020-7711' },
  ]);

  // Registered Driver User profile
  const [driverUser, setDriverUser] = useState(() => {
    try {
      const saved = localStorage.getItem('cvs_driver_user');
      return saved ? JSON.parse(saved) : {
        name: 'Ramesh Kumar',
        license: 'DL-02-2018-9843',
        vehicle: 'JK02-1234',
        phone: '+91 98765 43210',
        score: 92.5,
      };
    } catch (e) {
      return { name: 'Ramesh Kumar', license: 'DL-02-2018-9843', vehicle: 'JK02-1234', score: 92.5 };
    }
  });

  // Registered Passenger User profile
  const [passengerUser, setPassengerUser] = useState(() => {
    try {
      const saved = localStorage.getItem('cvs_passenger_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.name && parsed.name.toLowerCase().includes('deepika')) {
          parsed.name = 'ABC Passenger';
          localStorage.setItem('cvs_passenger_user', JSON.stringify(parsed));
        }
        return parsed;
      }
      return {
        name: 'ABC Passenger',
        phone: '+91 98111 22334',
        vehicle: 'JK02-1234',
        route: 'Route 55: Jammu Central ↔ Katra Basecamp',
        seat: '14A • Window',
      };
    } catch (e) {
      return { name: 'ABC Passenger', phone: '+91 98111 22334', route: 'Route 55: Jammu Central ↔ Katra Basecamp', seat: '14A' };
    }
  });

  // Mobile sidebar drawer open/close
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Backend Health State
  const [backendStatus, setBackendStatus] = useState('CHECKING'); // 'CONNECTED' | 'OFFLINE'
  const [healthData, setHealthData] = useState(null);

  // Search input state
  const [searchQuery, setSearchQuery] = useState('');

  // --------------------------------------------------------------------------
  // Notifications State & Dropdown Management
  // --------------------------------------------------------------------------
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifFilter, setNotifFilter] = useState('ALL'); // 'ALL' | 'SAFETY' | 'FLEET' | 'PASSENGER'
  const [notifications, setNotifications] = useState([
    {
      id: 'notif-1',
      title: 'Sharp Hairpin Ahead (R=42m)',
      desc: 'Advisory: Max safe curve speed restricted to 32 km/h on Patnitop NH44 sector.',
      time: '2 min ago',
      category: 'SAFETY',
      severity: 'ADVISORY',
      read: false,
      targetModule: 'DRIVER',
    },
    {
      id: 'notif-2',
      title: 'Tamper-Evident Blackbox Sealed',
      desc: 'Block #14 verified: SHA-256 cryptographic chain validated against Genesis ledger.',
      time: '12 min ago',
      category: 'FLEET',
      severity: 'SUCCESS',
      read: false,
      targetModule: 'ADMIN',
    },
    {
      id: 'notif-3',
      title: 'Cabin Occupancy Verified',
      desc: '18 / 32 passengers on Jammu Central ↔ Katra route (Within legal safety threshold).',
      time: '25 min ago',
      category: 'PASSENGER',
      severity: 'INFO',
      read: true,
      targetModule: 'PASSENGER',
    },
    {
      id: 'notif-4',
      title: 'Driver On-Duty Verification',
      desc: 'Ramesh Kumar on duty for vehicle JK02-1234. Active Safety Score: 92.5 / 100.',
      time: '1 hr ago',
      category: 'FLEET',
      severity: 'INFO',
      read: true,
      targetModule: 'DRIVER',
    },
  ]);

  const notifDropdownRef = useRef(null);

  // Unread counter
  const unreadCount = notifications.filter((n) => !n.read).length;

  // --------------------------------------------------------------------------
  // Universal Registration Modal State (Driver, Fleet Vehicle, Passenger)
  // --------------------------------------------------------------------------
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [registerTab, setRegisterTab] = useState('DRIVER'); // 'DRIVER' | 'VEHICLE' | 'PASSENGER'
  const [regStatus, setRegStatus] = useState('IDLE'); // 'IDLE' | 'SUBMITTING' | 'SUCCESS' | 'ERROR'
  const [regMsg, setRegMsg] = useState(null);

  // Form inputs for Driver
  const [regDriverName, setRegDriverName] = useState('');
  const [regDriverLicense, setRegDriverLicense] = useState('');
  const [regDriverVehicle, setRegDriverVehicle] = useState('JK02-1234');
  const [regDriverPhone, setRegDriverPhone] = useState('');

  // Form inputs for Fleet Vehicle
  const [regVehiclePlate, setRegVehiclePlate] = useState('');
  const [regVehicleModel, setRegVehicleModel] = useState('');
  const [regVehicleCapacity, setRegVehicleCapacity] = useState(32);
  const [regVehicleDriverId, setRegVehicleDriverId] = useState('');
  const [regVehicleRoute, setRegVehicleRoute] = useState('Jammu Central ↔ Katra Basecamp');

  // Form inputs for Passenger
  const [regPassengerName, setRegPassengerName] = useState('');
  const [regPassengerPhone, setRegPassengerPhone] = useState('');
  const [regPassengerVehicle, setRegPassengerVehicle] = useState('JK02-1234');
  const [regPassengerRoute, setRegPassengerRoute] = useState('Route 55: Jammu Central ↔ Katra Basecamp');
  const [regPassengerSeat, setRegPassengerSeat] = useState('Seat 14A • Window');

  // Fetch Fleet & Drivers from Backend
  const fetchFleetAndDrivers = useCallback(async () => {
    try {
      const [vRes, dRes] = await Promise.all([
        fetch('/api/vehicles'),
        fetch('/api/drivers'),
      ]);
      if (vRes.ok) {
        const vData = await vRes.json();
        if (Array.isArray(vData) && vData.length > 0) {
          const plates = vData.map((v) => v.registration);
          setAvailableVehicles(plates);
        }
      }
      if (dRes.ok) {
        const dData = await dRes.json();
        if (Array.isArray(dData) && dData.length > 0) {
          setAvailableDrivers(dData);
        }
      }
    } catch (e) {
      // Offline fallback preserved
    }
  }, []);

  // Check Backend Health & Fetch initial data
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
    fetchFleetAndDrivers();
    const interval = setInterval(checkHealth, 8000);
    return () => clearInterval(interval);
  }, [fetchFleetAndDrivers]);

  // Click outside to close notification dropdown
  useEffect(() => {
    function handleClickOutside(event) {
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    }
    if (showNotifications) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showNotifications]);

  // Escape key listener for modal and dropdown
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setShowNotifications(false);
        setShowRegisterModal(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close mobile sidebar on navigation
  const handleNavClick = (mod) => {
    setActiveModule(mod);
    setSidebarOpen(false);
  };

  // Open Registration Modal with specific tab
  const handleOpenRegister = (tab = 'DRIVER') => {
    setRegisterTab(tab);
    setRegStatus('IDLE');
    setRegMsg(null);
    setShowNotifications(false);
    setShowRegisterModal(true);
  };

  // Mark all notifications as read
  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  // Clear all notifications
  const handleClearNotifications = () => {
    setNotifications([]);
  };

  // Handle clicking a notification
  const handleNotificationClick = (notif) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    if (notif.targetModule) {
      setActiveModule(notif.targetModule);
      setShowNotifications(false);
    }
  };

  // --------------------------------------------------------------------------
  // Registration Form Submissions
  // --------------------------------------------------------------------------

  // 1. Register Commercial Driver
  const handleRegisterDriver = async (e) => {
    e.preventDefault();
    if (!regDriverName.trim() || !regDriverLicense.trim()) {
      setRegMsg({ type: 'error', text: 'Please fill driver name and valid license number.' });
      return;
    }
    setRegStatus('SUBMITTING');

    try {
      const res = await fetch('/api/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regDriverName.trim(),
          license_number: regDriverLicense.trim().toUpperCase(),
          rolling_safety_score: 100.0,
        }),
      });

      let driverData = null;
      if (res.ok) {
        driverData = await res.json();
      }

      const assignedPlate = (regDriverVehicle || selectedVehicle || 'JK02-1234').trim().toUpperCase();
      if (assignedPlate) {
        await fetch(
          `/api/vehicles?registration=${encodeURIComponent(assignedPlate)}${
            driverData?.id ? `&driver_id=${driverData.id}` : ''
          }`,
          { method: 'POST' }
        );
      }

      const updatedDriver = {
        id: driverData?.id || Date.now(),
        name: regDriverName.trim(),
        license: regDriverLicense.trim().toUpperCase(),
        vehicle: assignedPlate,
        phone: regDriverPhone.trim() || '+91 98765 43210',
        score: 100.0,
      };

      setDriverUser(updatedDriver);
      localStorage.setItem('cvs_driver_user', JSON.stringify(updatedDriver));
      setSelectedVehicle(assignedPlate);

      // Add a dynamic notification
      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Driver Registered: ${updatedDriver.name}`,
        desc: `License ${updatedDriver.license} assigned to vehicle ${assignedPlate}. Safety score set to 100%.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetModule: 'DRIVER',
      };
      setNotifications((prev) => [newNotif, ...prev]);

      setRegStatus('SUCCESS');
      setRegMsg({
        type: 'success',
        text: `Driver ${updatedDriver.name} successfully registered and assigned to ${assignedPlate}!`,
      });
      fetchFleetAndDrivers();

      setTimeout(() => {
        setShowRegisterModal(false);
        setActiveModule('DRIVER');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    } catch (err) {
      console.error('Driver registration error:', err);
      // Fallback local persistence
      const updatedDriver = {
        id: Date.now(),
        name: regDriverName.trim(),
        license: regDriverLicense.trim().toUpperCase(),
        vehicle: (regDriverVehicle || selectedVehicle || 'JK02-1234').trim().toUpperCase(),
        phone: regDriverPhone.trim() || '+91 98765 43210',
        score: 100.0,
      };
      setDriverUser(updatedDriver);
      localStorage.setItem('cvs_driver_user', JSON.stringify(updatedDriver));
      setSelectedVehicle(updatedDriver.vehicle);

      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Driver Registered: ${updatedDriver.name}`,
        desc: `License ${updatedDriver.license} provisioned locally for ${updatedDriver.vehicle}.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetModule: 'DRIVER',
      };
      setNotifications((prev) => [newNotif, ...prev]);

      setRegStatus('SUCCESS');
      setRegMsg({ type: 'success', text: `Driver ${updatedDriver.name} active in system!` });
      setTimeout(() => {
        setShowRegisterModal(false);
        setActiveModule('DRIVER');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    }
  };

  // 2. Register Fleet Vehicle
  const handleRegisterVehicle = async (e) => {
    e.preventDefault();
    if (!regVehiclePlate.trim()) {
      setRegMsg({ type: 'error', text: 'Please enter a vehicle registration plate.' });
      return;
    }
    setRegStatus('SUBMITTING');
    const cleanPlate = regVehiclePlate.trim().toUpperCase();
    const capacity = parseInt(regVehicleCapacity, 10) || 32;
    const driverId = regVehicleDriverId ? parseInt(regVehicleDriverId, 10) : null;

    try {
      const url = `/api/vehicles?registration=${encodeURIComponent(cleanPlate)}${
        driverId ? `&driver_id=${driverId}` : ''
      }&permitted_capacity=${capacity}`;
      const res = await fetch(url, { method: 'POST' });
      if (res.ok) {
        await res.json();
      }

      setAvailableVehicles((prev) => (prev.includes(cleanPlate) ? prev : [cleanPlate, ...prev]));
      setSelectedVehicle(cleanPlate);

      // Add dynamic notification
      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Fleet Vehicle Added: ${cleanPlate}`,
        desc: `Capacity: ${capacity} seats • Model: ${regVehicleModel || 'Commercial Bus'}. Ready for route dispatch.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetModule: 'ADMIN',
      };
      setNotifications((prev) => [newNotif, ...prev]);

      setRegStatus('SUCCESS');
      setRegMsg({
        type: 'success',
        text: `Vehicle ${cleanPlate} provisioned into fleet with ${capacity} seats!`,
      });
      fetchFleetAndDrivers();

      setTimeout(() => {
        setShowRegisterModal(false);
        setActiveModule('ADMIN');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    } catch (err) {
      console.error('Vehicle registration error:', err);
      setAvailableVehicles((prev) => (prev.includes(cleanPlate) ? prev : [cleanPlate, ...prev]));
      setSelectedVehicle(cleanPlate);

      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Fleet Vehicle Added: ${cleanPlate}`,
        desc: `Vehicle ${cleanPlate} provisioned into local fleet.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetModule: 'ADMIN',
      };
      setNotifications((prev) => [newNotif, ...prev]);

      setRegStatus('SUCCESS');
      setRegMsg({ type: 'success', text: `Vehicle ${cleanPlate} active!` });
      setTimeout(() => {
        setShowRegisterModal(false);
        setActiveModule('ADMIN');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    }
  };

  // 3. Register Passenger Profile
  const handleRegisterPassenger = async (e) => {
    e.preventDefault();
    if (!regPassengerName.trim()) {
      setRegMsg({ type: 'error', text: 'Please enter passenger name.' });
      return;
    }
    setRegStatus('SUBMITTING');

    const passengerData = {
      name: regPassengerName.trim(),
      phone: regPassengerPhone.trim() || '+91 98111 22334',
      vehicle: (regPassengerVehicle || selectedVehicle || 'JK02-1234').trim().toUpperCase(),
      route: regPassengerRoute.trim() || 'Route 55: Jammu Central ↔ Katra Basecamp',
      seat: regPassengerSeat.trim() || 'Seat 14A • Window',
    };

    setPassengerUser(passengerData);
    localStorage.setItem('cvs_passenger_user', JSON.stringify(passengerData));
    setSelectedVehicle(passengerData.vehicle);

    // Add dynamic notification
    const newNotif = {
      id: `notif-${Date.now()}`,
      title: `Passenger Profile Active: ${passengerData.name}`,
      desc: `Confirmed for ${passengerData.vehicle} (${passengerData.route}, ${passengerData.seat}). Live tracking ready.`,
      time: 'Just now',
      category: 'PASSENGER',
      severity: 'SUCCESS',
      read: false,
      targetModule: 'PASSENGER',
    };
    setNotifications((prev) => [newNotif, ...prev]);

    setRegStatus('SUCCESS');
    setRegMsg({
      type: 'success',
      text: `Welcome aboard, ${passengerData.name}! Live bus tracking activated.`,
    });

    setTimeout(() => {
      setShowRegisterModal(false);
      setActiveModule('PASSENGER');
      setRegStatus('IDLE');
      setRegMsg(null);
    }, 1200);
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

  // Header Title & Subtitle mapping with live registered users
  const getHeaderInfo = () => {
    switch (activeModule) {
      case 'DRIVER':
        return {
          title: 'Driver Cockpit',
          subtitle: 'Real-time safety, guidance and performance insights',
          user: {
            initials:
              driverUser.name
                .split(' ')
                .map((w) => w[0])
                .join('')
                .substring(0, 2)
                .toUpperCase() || 'DR',
            name: driverUser.name,
            role: 'Commercial Driver',
          },
        };
      case 'PASSENGER':
        return {
          title: 'Passenger App',
          subtitle: 'Track • Stay Informed • Travel Safer',
          user: {
            initials:
              passengerUser.name
                .split(' ')
                .map((w) => w[0])
                .join('')
                .substring(0, 2)
                .toUpperCase() || 'PA',
            name: passengerUser.name,
            role: 'Passenger',
          },
        };
      case 'ADMIN':
      case 'MAP':
      case 'REPORTS':
      case 'SETTINGS':
      default:
        return {
          title: 'Fleet Console',
          subtitle: 'Fleet Oversight • Safety • Compliance',
          user: {
            initials: 'AD',
            name: 'Operations Center',
            role: 'Fleet Manager',
          },
        };
    }
  };

  const headerInfo = getHeaderInfo();

  // Filtered Notifications
  const filteredNotifications = notifications.filter((n) => {
    if (notifFilter === 'ALL') return true;
    return n.category === notifFilter;
  });

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', background: 'var(--cvs-bg-primary)', color: 'var(--cvs-text-primary)' }}>
      {/* ====================================================================
          LEFT SIDEBAR (Persistent on Desktop, Drawer on Mobile)
          ==================================================================== */}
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

          {/* Quick Register Action Button in Sidebar */}
          <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #233b2a' }}>
            <button
              onClick={() => handleOpenRegister('DRIVER')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '12px',
                fontSize: '0.8rem',
                fontWeight: 700,
                border: '1px dashed #3f5e46',
                cursor: 'pointer',
                textAlign: 'left',
                backgroundColor: 'rgba(192, 86, 52, 0.12)',
                color: '#e8a590',
                transition: 'all 0.18s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(192, 86, 52, 0.22)';
                e.currentTarget.style.color = '#ffffff';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(192, 86, 52, 0.12)';
                e.currentTarget.style.color = '#e8a590';
              }}
            >
              <UserPlus size={16} />
              <span>+ Register / Add User</span>
            </button>
          </div>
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
            {backendStatus === 'CONNECTED'
              ? `Connected • ${availableVehicles.length} vehicles active`
              : 'Reconnecting cloud gateway…'}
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
            zIndex: 50,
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

              {/* ==============================================================
                  NOTIFICATION BELL WITH DROPDOWN PANEL
                  ============================================================== */}
              <div style={{ position: 'relative' }} ref={notifDropdownRef}>
                <button
                  onClick={() => setShowNotifications((prev) => !prev)}
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '50%',
                    backgroundColor: showNotifications ? '#f5eee9' : 'var(--cvs-bg-elevated)',
                    border: `1px solid ${showNotifications ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-border)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: showNotifications ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-text-secondary)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    position: 'relative',
                  }}
                  title="Notifications & Fleet Alerts"
                  aria-label="View notifications"
                >
                  <Bell size={17} />
                  {unreadCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-3px',
                        right: '-3px',
                        backgroundColor: 'var(--cvs-accent-terracotta)',
                        color: '#ffffff',
                        fontSize: '0.62rem',
                        fontWeight: 800,
                        minWidth: '18px',
                        height: '18px',
                        padding: '0 4px',
                        borderRadius: '100px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '2px solid #ffffff',
                        boxShadow: '0 1px 4px rgba(192, 86, 52, 0.4)',
                      }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>

                {/* Notification Dropdown Panel */}
                {showNotifications && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 10px)',
                      right: 0,
                      width: '410px',
                      maxWidth: 'calc(100vw - 28px)',
                      backgroundColor: '#ffffff',
                      borderRadius: '18px',
                      border: '1px solid var(--cvs-border)',
                      boxShadow: '0 18px 48px rgba(28, 46, 34, 0.18), 0 4px 12px rgba(0,0,0,0.06)',
                      overflow: 'hidden',
                      zIndex: 9999,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {/* Panel Header */}
                    <div
                      style={{
                        padding: '14px 18px',
                        borderBottom: '1px solid var(--cvs-border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: '#fbfcf9',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Bell size={16} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                        <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                          Notifications
                        </h3>
                        <span
                          style={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '100px',
                            backgroundColor: unreadCount > 0 ? '#fee2e2' : '#eaf3ec',
                            color: unreadCount > 0 ? '#c0392b' : '#2e7d44',
                          }}
                        >
                          {unreadCount > 0 ? `${unreadCount} New` : 'All Caught Up'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {unreadCount > 0 && (
                          <button
                            onClick={handleMarkAllRead}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--cvs-accent-terracotta)',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            title="Mark all as read"
                          >
                            <CheckCheck size={14} />
                            <span>Mark read</span>
                          </button>
                        )}
                        <button
                          onClick={() => setShowNotifications(false)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--cvs-text-muted)',
                            cursor: 'pointer',
                            padding: '2px',
                          }}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Category Filter Pills */}
                    <div
                      style={{
                        padding: '8px 14px',
                        borderBottom: '1px solid var(--cvs-border-subtle)',
                        display: 'flex',
                        gap: '6px',
                        backgroundColor: '#ffffff',
                        overflowX: 'auto',
                      }}
                    >
                      {[
                        { id: 'ALL', label: `All (${notifications.length})` },
                        { id: 'SAFETY', label: 'Safety' },
                        { id: 'FLEET', label: 'Fleet' },
                        { id: 'PASSENGER', label: 'Passenger' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setNotifFilter(tab.id)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '100px',
                            fontSize: '0.7rem',
                            fontWeight: notifFilter === tab.id ? 700 : 500,
                            backgroundColor: notifFilter === tab.id ? 'var(--cvs-sidebar-bg)' : 'var(--cvs-bg-elevated)',
                            color: notifFilter === tab.id ? '#ffffff' : 'var(--cvs-text-secondary)',
                            border: '1px solid',
                            borderColor: notifFilter === tab.id ? 'var(--cvs-sidebar-bg)' : 'var(--cvs-border)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Notifications List */}
                    <div style={{ maxHeight: '280px', overflowY: 'auto' }}>
                      {filteredNotifications.length === 0 ? (
                        <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--cvs-text-muted)' }}>
                          <Bell size={24} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                          <p style={{ fontSize: '0.8rem', fontWeight: 600 }}>No notifications in this category</p>
                        </div>
                      ) : (
                        filteredNotifications.map((notif) => {
                          const isUnread = !notif.read;
                          return (
                            <div
                              key={notif.id}
                              onClick={() => handleNotificationClick(notif)}
                              style={{
                                padding: '12px 16px',
                                borderBottom: '1px solid var(--cvs-border-subtle)',
                                backgroundColor: isUnread ? '#fffaf8' : '#ffffff',
                                cursor: 'pointer',
                                transition: 'background-color 0.15s ease',
                                display: 'flex',
                                gap: '12px',
                                alignItems: 'flex-start',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = isUnread ? '#fdf2ec' : '#f8faf6';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = isUnread ? '#fffaf8' : '#ffffff';
                              }}
                            >
                              {/* Category Icon */}
                              <div
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '10px',
                                  backgroundColor:
                                    notif.category === 'SAFETY'
                                      ? '#fef3c7'
                                      : notif.category === 'PASSENGER'
                                      ? '#dbeafe'
                                      : '#eaf3ec',
                                  color:
                                    notif.category === 'SAFETY'
                                      ? '#d97706'
                                      : notif.category === 'PASSENGER'
                                      ? '#2563eb'
                                      : '#2e7d44',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {notif.category === 'SAFETY' ? (
                                  <AlertTriangle size={16} />
                                ) : notif.category === 'PASSENGER' ? (
                                  <Users size={16} />
                                ) : (
                                  <Truck size={16} />
                                )}
                              </div>

                              {/* Notification Body */}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                  <p style={{ fontSize: '0.78rem', fontWeight: isUnread ? 800 : 700, color: 'var(--cvs-text-primary)' }}>
                                    {notif.title}
                                  </p>
                                  {isUnread && (
                                    <span
                                      style={{
                                        width: '7px',
                                        height: '7px',
                                        borderRadius: '50%',
                                        backgroundColor: 'var(--cvs-accent-terracotta)',
                                        flexShrink: 0,
                                      }}
                                    />
                                  )}
                                </div>
                                <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-secondary)', marginTop: '2px', lineHeight: 1.35 }}>
                                  {notif.desc}
                                </p>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
                                    {notif.time}
                                  </span>
                                  {notif.targetModule && (
                                    <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--cvs-accent-terracotta)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                      View <ExternalLink size={10} />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* ==========================================================
                        QUICK REGISTRATION ACTION BAR (Inside Notifications Panel!)
                        ========================================================== */}
                    <div
                      style={{
                        padding: '14px 16px',
                        backgroundColor: '#f5f7f3',
                        borderTop: '1px solid var(--cvs-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--cvs-text-primary)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                          ⚡ Quick Register & Provision
                        </span>
                        <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                          Multi-role Setup
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                        <button
                          onClick={() => handleOpenRegister('DRIVER')}
                          style={{
                            padding: '7px 4px',
                            borderRadius: '10px',
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--cvs-border)',
                            color: 'var(--cvs-text-primary)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-accent-terracotta)';
                            e.currentTarget.style.color = 'var(--cvs-accent-terracotta)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-border)';
                            e.currentTarget.style.color = 'var(--cvs-text-primary)';
                          }}
                        >
                          <Truck size={12} />
                          <span>+ Driver</span>
                        </button>

                        <button
                          onClick={() => handleOpenRegister('VEHICLE')}
                          style={{
                            padding: '7px 4px',
                            borderRadius: '10px',
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--cvs-border)',
                            color: 'var(--cvs-text-primary)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-accent-terracotta)';
                            e.currentTarget.style.color = 'var(--cvs-accent-terracotta)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-border)';
                            e.currentTarget.style.color = 'var(--cvs-text-primary)';
                          }}
                        >
                          <Car size={12} />
                          <span>+ Vehicle</span>
                        </button>

                        <button
                          onClick={() => handleOpenRegister('PASSENGER')}
                          style={{
                            padding: '7px 4px',
                            borderRadius: '10px',
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--cvs-border)',
                            color: 'var(--cvs-text-primary)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-accent-terracotta)';
                            e.currentTarget.style.color = 'var(--cvs-accent-terracotta)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--cvs-border)';
                            e.currentTarget.style.color = 'var(--cvs-text-primary)';
                          }}
                        >
                          <Users size={12} />
                          <span>+ Passenger</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ==============================================================
                  USER PROFILE PILL (Click opens Universal Registration Modal)
                  ============================================================== */}
              <div
                onClick={() => handleOpenRegister(activeModule === 'PASSENGER' ? 'PASSENGER' : activeModule === 'DRIVER' ? 'DRIVER' : 'VEHICLE')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '4px 10px 4px 6px',
                  borderRadius: '100px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--cvs-accent-terracotta)')}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--cvs-border)')}
                title="Click to Switch Profile or Register New"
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
                activeDriver={driverUser}
              />
            )}

            {activeModule === 'PASSENGER' && (
              <PassengerMobileView
                selectedVehicle={selectedVehicle}
                onVehicleChange={setSelectedVehicle}
                passengerProfile={passengerUser}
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

      {/* ====================================================================
          UNIVERSAL MULTI-ROLE REGISTRATION MODAL (Driver, Fleet, Passenger)
          ==================================================================== */}
      {showRegisterModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 26, 19, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRegisterModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '22px',
              maxWidth: '560px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.22)',
              border: '1px solid var(--cvs-border)',
              display: 'flex',
              flexDirection: 'column',
              animation: 'fadeIn 0.15s ease',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '20px 24px 16px',
                borderBottom: '1px solid var(--cvs-border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    backgroundColor: 'rgba(192, 86, 52, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--cvs-accent-terracotta)',
                  }}
                >
                  <UserPlus size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Universal Registration Hub
                  </h3>
                  <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                    Provision Commercial Driver, Fleet Bus, or Passenger Profile
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowRegisterModal(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--cvs-text-muted)',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '8px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* 3 Role Selection Tabs */}
            <div
              style={{
                display: 'flex',
                gap: '8px',
                padding: '12px 24px 0',
                borderBottom: '1px solid var(--cvs-border-subtle)',
                backgroundColor: '#fbfcf9',
              }}
            >
              {[
                { id: 'DRIVER', label: 'Commercial Driver', icon: Truck },
                { id: 'VEHICLE', label: 'Fleet Vehicle', icon: Car },
                { id: 'PASSENGER', label: 'Passenger', icon: Users },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = registerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setRegisterTab(tab.id);
                      setRegMsg(null);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      border: 'none',
                      borderBottom: `3px solid ${isActive ? 'var(--cvs-accent-terracotta)' : 'transparent'}`,
                      backgroundColor: 'transparent',
                      color: isActive ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-text-secondary)',
                      fontSize: '0.82rem',
                      fontWeight: isActive ? 800 : 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Icon size={16} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Modal Body / Forms */}
            <div style={{ padding: '20px 24px' }}>
              {/* Status Banner / Notification Feedback */}
              {regMsg && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '12px',
                    marginBottom: '18px',
                    backgroundColor: regMsg.type === 'success' ? '#eaf3ec' : '#fee2e2',
                    border: `1px solid ${regMsg.type === 'success' ? '#c7decb' : '#fecaca'}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  {regMsg.type === 'success' ? (
                    <CheckCircle2 size={18} style={{ color: '#2e7d44', flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={18} style={{ color: '#c0392b', flexShrink: 0 }} />
                  )}
                  <p style={{ fontSize: '0.78rem', fontWeight: 600, color: regMsg.type === 'success' ? '#2e7d44' : '#c0392b' }}>
                    {regMsg.text}
                  </p>
                </div>
              )}

              {/* --------------------------------------------------------
                  TAB 1: DRIVER REGISTRATION
                  -------------------------------------------------------- */}
              {registerTab === 'DRIVER' && (
                <form onSubmit={handleRegisterDriver} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Driver Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. ABC Driver or Ramesh Kumar"
                      value={regDriverName}
                      onChange={(e) => setRegDriverName(e.target.value)}
                      className="form-input"
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Commercial Driving License *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. DL-042023009912"
                        value={regDriverLicense}
                        onChange={(e) => setRegDriverLicense(e.target.value)}
                        className="form-input"
                        style={{ width: '100%', textTransform: 'uppercase' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Contact Phone
                      </label>
                      <input
                        type="tel"
                        placeholder="e.g. +91 98765 43210"
                        value={regDriverPhone}
                        onChange={(e) => setRegDriverPhone(e.target.value)}
                        className="form-input"
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Assign to Commercial Vehicle
                    </label>
                    <select
                      value={regDriverVehicle}
                      onChange={(e) => setRegDriverVehicle(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', cursor: 'pointer' }}
                    >
                      {availableVehicles.map((plate) => (
                        <option key={plate} value={plate}>
                          {plate} (Active Fleet Bus)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#f5f7f3', border: '1px solid var(--cvs-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700 }}>Initial Rolling Safety Score</span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#2e7d44' }}>100.0 / 100</span>
                    </div>
                    <p style={{ fontSize: '0.67rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>
                      New commercial drivers commence at full 100% compliance credit.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={regStatus === 'SUBMITTING'}
                    className="btn btn-primary"
                    style={{
                      padding: '12px 20px',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      marginTop: '8px',
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Truck size={16} />
                    <span>{regStatus === 'SUBMITTING' ? 'Registering Driver…' : 'Register Commercial Driver'}</span>
                  </button>
                </form>
              )}

              {/* --------------------------------------------------------
                  TAB 2: FLEET VEHICLE REGISTRATION
                  -------------------------------------------------------- */}
              {registerTab === 'VEHICLE' && (
                <form onSubmit={handleRegisterVehicle} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Vehicle Registration Plate *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. JK02-9988"
                        value={regVehiclePlate}
                        onChange={(e) => setRegVehiclePlate(e.target.value)}
                        className="form-input"
                        style={{ width: '100%', textTransform: 'uppercase' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Passenger Seating Capacity *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="120"
                        required
                        value={regVehicleCapacity}
                        onChange={(e) => setRegVehicleCapacity(e.target.value)}
                        className="form-input"
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Vehicle Make & Model
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Tata Starbus Ultra 32-Seater"
                      value={regVehicleModel}
                      onChange={(e) => setRegVehicleModel(e.target.value)}
                      className="form-input"
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Assign Primary Driver (Optional)
                    </label>
                    <select
                      value={regVehicleDriverId}
                      onChange={(e) => setRegVehicleDriverId(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', cursor: 'pointer' }}
                    >
                      <option value="">Unassigned (Assign Later)</option>
                      {availableDrivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.license_number})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Designated Corridor / Route
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. NH44 Jammu Central ↔ Katra Express"
                      value={regVehicleRoute}
                      onChange={(e) => setRegVehicleRoute(e.target.value)}
                      className="form-input"
                      style={{ width: '100%' }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={regStatus === 'SUBMITTING'}
                    className="btn btn-primary"
                    style={{
                      padding: '12px 20px',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      marginTop: '8px',
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Car size={16} />
                    <span>{regStatus === 'SUBMITTING' ? 'Provisioning Vehicle…' : 'Register Fleet Vehicle'}</span>
                  </button>
                </form>
              )}

              {/* --------------------------------------------------------
                  TAB 3: PASSENGER REGISTRATION
                  -------------------------------------------------------- */}
              {registerTab === 'PASSENGER' && (
                <form onSubmit={handleRegisterPassenger} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                      Passenger Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. ABC Passenger"
                      value={regPassengerName}
                      onChange={(e) => setRegPassengerName(e.target.value)}
                      className="form-input"
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Emergency Contact Phone
                      </label>
                      <input
                        type="tel"
                        placeholder="e.g. +91 98111 22334"
                        value={regPassengerPhone}
                        onChange={(e) => setRegPassengerPhone(e.target.value)}
                        className="form-input"
                        style={{ width: '100%' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Boarded Bus / Vehicle Plate
                      </label>
                      <select
                        value={regPassengerVehicle}
                        onChange={(e) => setRegPassengerVehicle(e.target.value)}
                        className="form-input"
                        style={{ width: '100%', cursor: 'pointer' }}
                      >
                        {availableVehicles.map((plate) => (
                          <option key={plate} value={plate}>
                            {plate} (Route 55 Express)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Transit Route
                      </label>
                      <input
                        type="text"
                        value={regPassengerRoute}
                        onChange={(e) => setRegPassengerRoute(e.target.value)}
                        className="form-input"
                        style={{ width: '100%' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
                        Seat Allocation
                      </label>
                      <input
                        type="text"
                        value={regPassengerSeat}
                        onChange={(e) => setRegPassengerSeat(e.target.value)}
                        className="form-input"
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#eef6fc', border: '1px solid #d0e4f7' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Shield size={16} style={{ color: '#2563eb' }} />
                      <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1e40af' }}>
                        Crowdsourced Passenger Safety Shield
                      </span>
                    </div>
                    <p style={{ fontSize: '0.68rem', color: '#3b82f6', marginTop: '3px' }}>
                      Activating your passenger profile enables live seat occupancy tracking, route ETA updates, and one-tap SOS alerts.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={regStatus === 'SUBMITTING'}
                    className="btn btn-primary"
                    style={{
                      padding: '12px 20px',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      marginTop: '8px',
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Users size={16} />
                    <span>{regStatus === 'SUBMITTING' ? 'Saving Profile…' : 'Activate Passenger Profile & Track Bus'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
