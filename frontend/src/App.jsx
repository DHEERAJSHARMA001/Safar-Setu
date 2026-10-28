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
  Lock,
  Unlock,
  LogOut,
  ArrowRight,
  Gauge,
  Bus,
  Star,
  Key,
  AlertOctagon,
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
  // --------------------------------------------------------------------------
  // ROLE-BASED ACCESS CONTROL (RBAC) STATE
  // Roles: 'GATEWAY' | 'DRIVER' | 'PASSENGER' | 'FLEET'
  // --------------------------------------------------------------------------
  const [authRole, setAuthRole] = useState(() => {
    const hash = window.location.hash.toLowerCase();
    if (hash === '#/driver') return 'DRIVER';
    if (hash === '#/passenger') return 'PASSENGER';
    if (hash === '#/fleet' && sessionStorage.getItem('cvs_fleet_unlocked') === 'true') return 'FLEET';
    const saved = localStorage.getItem('cvs_auth_role');
    if (saved === 'DRIVER' || saved === 'PASSENGER') return saved;
    if (saved === 'FLEET' && sessionStorage.getItem('cvs_fleet_unlocked') === 'true') return 'FLEET';
    return 'GATEWAY';
  });

  // Role-Specific Sub-Navigation:
  // For Driver: 'COCKPIT' | 'LOGS' | 'DIAG'
  const [driverSubView, setDriverSubView] = useState('COCKPIT');
  // For Passenger: 'TRACKER' | 'SEATS' | 'FEEDBACK'
  const [passengerSubView, setPassengerSubView] = useState('TRACKER');
  // For Fleet: 'FLEET' | 'MAP' | 'VERIFY' | 'REPORTS'
  const [fleetSubView, setFleetSubView] = useState('FLEET');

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

  // Mobile & Desktop sidebar visibility
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true));

  // Backend Health State
  const [backendStatus, setBackendStatus] = useState('CHECKING'); // 'CONNECTED' | 'OFFLINE'
  const [healthData, setHealthData] = useState(null);

  // Fleet PIN Gate Modal State
  const [showFleetPinModal, setShowFleetPinModal] = useState(false);
  const [fleetPinInput, setFleetPinInput] = useState('');
  const [fleetPinError, setFleetPinError] = useState(false);

  // Search input state
  const [searchQuery, setSearchQuery] = useState('');

  // --------------------------------------------------------------------------
  // Notifications State & Dropdown Management
  // --------------------------------------------------------------------------
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifFilter, setNotifFilter] = useState('ALL');
  const [notifications, setNotifications] = useState([
    {
      id: 'notif-1',
      title: 'Sharp Hairpin Ahead (R=42m)',
      desc: 'Advisory: Max safe curve speed restricted to 32 km/h on Patnitop NH44 sector.',
      time: '2 min ago',
      category: 'SAFETY',
      severity: 'ADVISORY',
      read: false,
      targetRole: 'DRIVER',
    },
    {
      id: 'notif-2',
      title: 'Tamper-Evident Blackbox Sealed',
      desc: 'Block #14 verified: SHA-256 cryptographic chain validated against Genesis ledger.',
      time: '12 min ago',
      category: 'FLEET',
      severity: 'SUCCESS',
      read: false,
      targetRole: 'FLEET',
    },
    {
      id: 'notif-3',
      title: 'Cabin Occupancy Verified',
      desc: '18 / 32 passengers on Jammu Central ↔ Katra route (Within legal safety threshold).',
      time: '25 min ago',
      category: 'PASSENGER',
      severity: 'INFO',
      read: true,
      targetRole: 'PASSENGER',
    },
    {
      id: 'notif-4',
      title: 'Driver On-Duty Verification',
      desc: 'Ramesh Kumar on duty for vehicle JK02-1234. Active Safety Score: 92.5 / 100.',
      time: '1 hr ago',
      category: 'FLEET',
      severity: 'INFO',
      read: true,
      targetRole: 'DRIVER',
    },
  ]);

  const notifDropdownRef = useRef(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  // --------------------------------------------------------------------------
  // Universal Registration Modal State (Driver, Fleet Vehicle, Passenger)
  // --------------------------------------------------------------------------
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [registerTab, setRegisterTab] = useState('DRIVER');
  const [regStatus, setRegStatus] = useState('IDLE');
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

  // Synchronize hash changes with role access
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#/driver') {
        setAuthRole('DRIVER');
        localStorage.setItem('cvs_auth_role', 'DRIVER');
      } else if (hash === '#/passenger') {
        setAuthRole('PASSENGER');
        localStorage.setItem('cvs_auth_role', 'PASSENGER');
      } else if (hash === '#/fleet') {
        const isUnlocked = sessionStorage.getItem('cvs_fleet_unlocked') === 'true';
        if (isUnlocked) {
          setAuthRole('FLEET');
          localStorage.setItem('cvs_auth_role', 'FLEET');
        } else {
          setShowFleetPinModal(true);
        }
      } else if (hash === '#/portal' || hash === '') {
        setAuthRole('GATEWAY');
        localStorage.removeItem('cvs_auth_role');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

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
        setShowFleetPinModal(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // --------------------------------------------------------------------------
  // Role Authentication & Navigation Functions
  // --------------------------------------------------------------------------
  const enterRole = (role) => {
    if (role === 'DRIVER') {
      setAuthRole('DRIVER');
      localStorage.setItem('cvs_auth_role', 'DRIVER');
      window.location.hash = '#/driver';
      setSidebarOpen(false);
    } else if (role === 'PASSENGER') {
      setAuthRole('PASSENGER');
      localStorage.setItem('cvs_auth_role', 'PASSENGER');
      window.location.hash = '#/passenger';
      setSidebarOpen(false);
    } else if (role === 'FLEET') {
      const isUnlocked = sessionStorage.getItem('cvs_fleet_unlocked') === 'true';
      if (isUnlocked) {
        setAuthRole('FLEET');
        localStorage.setItem('cvs_auth_role', 'FLEET');
        window.location.hash = '#/fleet';
        setSidebarOpen(false);
      } else {
        setShowFleetPinModal(true);
      }
    }
  };

  const handleUnlockFleetPin = (e) => {
    if (e) e.preventDefault();
    if (fleetPinInput.trim() === '1234' || fleetPinInput.trim().toUpperCase() === 'ADMIN') {
      sessionStorage.setItem('cvs_fleet_unlocked', 'true');
      setShowFleetPinModal(false);
      setFleetPinError(false);
      setFleetPinInput('');
      setAuthRole('FLEET');
      localStorage.setItem('cvs_auth_role', 'FLEET');
      window.location.hash = '#/fleet';
    } else {
      setFleetPinError(true);
    }
  };

  const handleDemoUnlockFleet = () => {
    sessionStorage.setItem('cvs_fleet_unlocked', 'true');
    setShowFleetPinModal(false);
    setFleetPinError(false);
    setFleetPinInput('');
    setAuthRole('FLEET');
    localStorage.setItem('cvs_auth_role', 'FLEET');
    window.location.hash = '#/fleet';
  };

  const exitToGateway = () => {
    setAuthRole('GATEWAY');
    localStorage.removeItem('cvs_auth_role');
    window.location.hash = '#/portal';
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

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  // --------------------------------------------------------------------------
  // Registration Form Submissions
  // --------------------------------------------------------------------------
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

      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Driver Registered: ${updatedDriver.name}`,
        desc: `License ${updatedDriver.license} assigned to vehicle ${assignedPlate}. Safety score set to 100%.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetRole: 'DRIVER',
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
        enterRole('DRIVER');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    } catch (err) {
      console.error('Driver registration error:', err);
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

      setRegStatus('SUCCESS');
      setRegMsg({ type: 'success', text: `Driver ${updatedDriver.name} active in system!` });
      setTimeout(() => {
        setShowRegisterModal(false);
        enterRole('DRIVER');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    }
  };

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

      const newNotif = {
        id: `notif-${Date.now()}`,
        title: `Fleet Vehicle Added: ${cleanPlate}`,
        desc: `Capacity: ${capacity} seats • Model: ${regVehicleModel || 'Commercial Bus'}. Ready for route dispatch.`,
        time: 'Just now',
        category: 'FLEET',
        severity: 'SUCCESS',
        read: false,
        targetRole: 'FLEET',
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
        enterRole('FLEET');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    } catch (err) {
      console.error('Vehicle registration error:', err);
      setAvailableVehicles((prev) => (prev.includes(cleanPlate) ? prev : [cleanPlate, ...prev]));
      setSelectedVehicle(cleanPlate);

      setRegStatus('SUCCESS');
      setRegMsg({ type: 'success', text: `Vehicle ${cleanPlate} active!` });
      setTimeout(() => {
        setShowRegisterModal(false);
        enterRole('FLEET');
        setRegStatus('IDLE');
        setRegMsg(null);
      }, 1200);
    }
  };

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

    const newNotif = {
      id: `notif-${Date.now()}`,
      title: `Passenger Profile Active: ${passengerData.name}`,
      desc: `Confirmed for ${passengerData.vehicle} (${passengerData.route}, ${passengerData.seat}). Live tracking ready.`,
      time: 'Just now',
      category: 'PASSENGER',
      severity: 'SUCCESS',
      read: false,
      targetRole: 'PASSENGER',
    };
    setNotifications((prev) => [newNotif, ...prev]);

    setRegStatus('SUCCESS');
    setRegMsg({
      type: 'success',
      text: `Welcome aboard, ${passengerData.name}! Live bus tracking activated.`,
    });

    setTimeout(() => {
      setShowRegisterModal(false);
      enterRole('PASSENGER');
      setRegStatus('IDLE');
      setRegMsg(null);
    }, 1200);
  };

  // --------------------------------------------------------------------------
  // Header Identity & Navigation definitions based on current role
  // --------------------------------------------------------------------------
  const getHeaderInfo = () => {
    switch (authRole) {
      case 'DRIVER': {
        let subTitleText = 'Driving Speed HUD & Curves';
        let subDesc = `Active Vehicle: ${selectedVehicle} • Speed Guidance & Cabin Safety`;
        if (driverSubView === 'LOGS') {
          subTitleText = 'Tamper-Evident Blackbox Ledger';
          subDesc = `Cryptographic SHA-256 Tamper-Proof Audit Chain • ${selectedVehicle}`;
        } else if (driverSubView === 'DIAG') {
          subTitleText = 'Hardware IMU & Telemetry Diagnostics';
          subDesc = '3-Axis Gyroscope, Accelerometer & Edge Vision Diagnostics';
        }
        return {
          title: `Driver Cockpit • ${subTitleText}`,
          subtitle: subDesc,
          badge: 'Commercial Driver',
          badgeColor: '#2e7d44',
          badgeBg: '#eaf3ec',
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
      }
      case 'PASSENGER': {
        let subTitleText = 'Live Route Tracker';
        let subDesc = `Route 55 • Jammu Central ↔ Katra Basecamp • Vehicle ${selectedVehicle}`;
        if (passengerSubView === 'SEATS') {
          subTitleText = 'Cabin Occupancy & Seating Comfort';
          subDesc = 'Real-Time Cabin Seat Availability & Comfort Level';
        } else if (passengerSubView === 'FEEDBACK') {
          subTitleText = 'Trip Rating & Emergency SOS';
          subDesc = 'Passenger Safety Review & Direct Authority Emergency Assistance';
        }
        return {
          title: `Passenger Transit Hub • ${subTitleText}`,
          subtitle: subDesc,
          badge: 'Public Passenger',
          badgeColor: '#2563eb',
          badgeBg: '#dbeafe',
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
      }
      case 'FLEET': {
        let subTitleText = 'Fleet Overview';
        let subDesc = 'Live Fleet Oversight • Telemetry & Active Incidents';
        if (fleetSubView === 'MAP') {
          subTitleText = 'Live GIS Route Map';
          subDesc = 'Interactive Leaflet Fleet Map • NH44 Route Tracking';
        } else if (fleetSubView === 'VERIFY') {
          subTitleText = 'Cryptographic Ledger Verifier';
          subDesc = 'Tamper-Evident SHA-256 Chain Verification & Integrity Audit';
        } else if (fleetSubView === 'REPORTS') {
          subTitleText = 'Regulatory Compliance Reports';
          subDesc = 'Statutory AIS-140 & DPDP Act 2023 Compliance Logs';
        }
        return {
          title: `Fleet Operations Console • ${subTitleText}`,
          subtitle: subDesc,
          badge: 'Transport Authority',
          badgeColor: '#c05634',
          badgeBg: '#fee2e2',
          user: {
            initials: 'AD',
            name: 'Operations Center',
            role: 'Fleet Manager',
          },
        };
      }
      default:
        return {
          title: 'Role Access Gateway',
          subtitle: 'Select an authorized access portal to continue',
          badge: 'Gateway',
          badgeColor: '#7e9182',
          badgeBg: '#f1f3f0',
          user: { initials: 'CV', name: 'Select Role', role: 'Portal' },
        };
    }
  };

  const headerInfo = getHeaderInfo();

  // Filtered Notifications
  const filteredNotifications = notifications.filter((n) => {
    if (notifFilter === 'ALL') return true;
    return n.category === notifFilter;
  });

  // ==========================================================================
  // VIEW 1: ROLE ACCESS GATEWAY (When no role is selected or upon logging out)
  // ==========================================================================
  if (authRole === 'GATEWAY') {
    return (
      <div style={{ minHeight: '100dvh', backgroundColor: 'var(--cvs-bg-primary)', display: 'flex', flexDirection: 'column' }}>
        {/* Top Header of Gateway */}
        <header
          style={{
            backgroundColor: '#ffffff',
            borderBottom: '1px solid var(--cvs-border)',
            padding: '16px 28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: 'var(--cvs-shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #c05634, #8b3c22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(192, 86, 52, 0.35)',
              }}
            >
              <Shield size={22} style={{ color: '#ffffff' }} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--cvs-text-primary)', letterSpacing: '-0.01em', lineHeight: 1.2 }}>
                Commercial Vehicle Safety Platform
              </h1>
              <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                Role-Based Access Control & Identity Gateway
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                borderRadius: '100px',
                backgroundColor: backendStatus === 'CONNECTED' ? '#eaf3ec' : '#fee2e2',
                border: `1px solid ${backendStatus === 'CONNECTED' ? '#c7decb' : '#fecaca'}`,
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: backendStatus === 'CONNECTED' ? '#2e7d44' : '#c0392b',
                }}
              />
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: backendStatus === 'CONNECTED' ? '#2e7d44' : '#c0392b' }}>
                {backendStatus === 'CONNECTED' ? 'System Online' : 'System Offline'}
              </span>
            </div>
          </div>
        </header>

        {/* Central Gateway Content */}
        <main style={{ flex: 1, padding: '36px 20px', maxWidth: '1200px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', marginBottom: '36px' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                padding: '4px 12px',
                borderRadius: '100px',
                backgroundColor: '#e6ede3',
                color: 'var(--cvs-text-primary)',
                display: 'inline-block',
                marginBottom: '10px',
              }}
            >
              ✦ Strict Multi-Role Separation Architecture
            </span>
            <h2 style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--cvs-text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
              Choose Your Authorized Operating Portal
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--cvs-text-secondary)', maxWidth: '640px', margin: '10px auto 0' }}>
              Each section operates as an isolated environment with strict access control. Drivers, passengers, and fleet operators can only access their designated module.
            </p>
          </div>

          {/* 3 Dedicated Portal Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
            {/* PORTAL 1: COMMERCIAL DRIVER */}
            <div
              className="cvs-card"
              style={{
                padding: '28px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: '4px solid #2e7d44',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      backgroundColor: '#eaf3ec',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#2e7d44',
                    }}
                  >
                    <Truck size={24} />
                  </div>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: '100px',
                      backgroundColor: '#eaf3ec',
                      color: '#2e7d44',
                    }}
                  >
                    Commercial Driver
                  </span>
                </div>

                <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--cvs-text-primary)', marginBottom: '8px' }}>
                  Driver Cockpit
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)', lineHeight: 1.5, marginBottom: '20px' }}>
                  Driver mobile terminal for live GPS corridor tracking and safe speed guidance HUD. Synchronized with vehicle on-board AIS-140 CCTV cameras for fatigue and curve safety.
                </p>

                {/* Identity Preview Box */}
                <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: 'var(--cvs-bg-elevated)', border: '1px solid var(--cvs-border)', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Assigned Driver:</span>
                    <strong style={{ color: 'var(--cvs-text-primary)' }}>{driverUser.name}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>License:</span>
                    <code style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{driverUser.license}</code>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Vehicle Plate:</span>
                    <strong style={{ color: '#2e7d44' }}>{driverUser.vehicle}</strong>
                  </div>
                </div>
              </div>

              <div>
                <button
                  onClick={() => enterRole('DRIVER')}
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    padding: '13px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    backgroundColor: '#1c2e22',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <span>Enter Driver Cockpit</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  onClick={() => handleOpenRegister('DRIVER')}
                  style={{
                    width: '100%',
                    marginTop: '8px',
                    background: 'transparent',
                    border: 'none',
                    fontSize: '0.72rem',
                    color: 'var(--cvs-accent-terracotta)',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  + Register New Commercial Driver
                </button>
              </div>
            </div>

            {/* PORTAL 2: PUBLIC PASSENGER HUB */}
            <div
              className="cvs-card"
              style={{
                padding: '28px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: '4px solid #2563eb',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      backgroundColor: '#dbeafe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#2563eb',
                    }}
                  >
                    <Users size={24} />
                  </div>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: '100px',
                      backgroundColor: '#dbeafe',
                      color: '#2563eb',
                    }}
                  >
                    Public Transit
                  </span>
                </div>

                <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--cvs-text-primary)', marginBottom: '8px' }}>
                  Passenger Transit App
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)', lineHeight: 1.5, marginBottom: '20px' }}>
                  Designed for commuters and bus passengers. Real-time NH-44 bus tracking, live cabin seat availability, driver safety ratings, and one-tap Passenger Distress SOS.
                </p>

                {/* Identity Preview Box */}
                <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: 'var(--cvs-bg-elevated)', border: '1px solid var(--cvs-border)', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Passenger:</span>
                    <strong style={{ color: 'var(--cvs-text-primary)' }}>{passengerUser.name}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Route:</span>
                    <strong>Route 55 (Jammu ↔ Katra)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Seat Booking:</span>
                    <strong style={{ color: '#2563eb' }}>{passengerUser.seat}</strong>
                  </div>
                </div>
              </div>

              <div>
                <button
                  onClick={() => enterRole('PASSENGER')}
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    padding: '13px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    backgroundColor: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <span>Open Passenger App</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  onClick={() => handleOpenRegister('PASSENGER')}
                  style={{
                    width: '100%',
                    marginTop: '8px',
                    background: 'transparent',
                    border: 'none',
                    fontSize: '0.72rem',
                    color: '#2563eb',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  + Setup New Passenger Profile
                </button>
              </div>
            </div>

            {/* PORTAL 3: FLEET OPERATIONS & TRANSPORT AUTHORITY */}
            <div
              className="cvs-card"
              style={{
                padding: '28px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: '4px solid var(--cvs-accent-terracotta)',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      backgroundColor: '#fee2e2',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--cvs-accent-terracotta)',
                    }}
                  >
                    <LayoutDashboard size={24} />
                  </div>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: '100px',
                      backgroundColor: '#fee2e2',
                      color: '#c0392b',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Lock size={11} /> PIN Protected
                  </span>
                </div>

                <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--cvs-text-primary)', marginBottom: '8px' }}>
                  Fleet Operations Console
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)', lineHeight: 1.5, marginBottom: '20px' }}>
                  Restricted to Fleet Managers and Transport Authorities. Live Leaflet GIS fleet tracking, SHA-256 blackbox chain validator, driver scorecards, and audited DPDP evidence vault.
                </p>

                {/* Security Passcode Box */}
                <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#fffaf8', border: '1px solid #fbdad0', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>Security Passcode:</span>
                    <button
                      onClick={handleDemoUnlockFleet}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--cvs-accent-terracotta)',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      Demo Quick-Unlock (1234)
                    </button>
                  </div>
                  <input
                    type="password"
                    placeholder="Enter Authority PIN (1234)"
                    value={fleetPinInput}
                    onChange={(e) => {
                      setFleetPinInput(e.target.value);
                      setFleetPinError(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleUnlockFleetPin(e);
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${fleetPinError ? '#c0392b' : 'var(--cvs-border)'}`,
                      fontSize: '0.82rem',
                      fontFamily: 'var(--font-mono)',
                      outline: 'none',
                    }}
                  />
                  {fleetPinError && (
                    <p style={{ fontSize: '0.67rem', color: '#c0392b', fontWeight: 700, marginTop: '4px' }}>
                      Incorrect PIN. Use demo PIN: 1234
                    </p>
                  )}
                </div>
              </div>

              <div>
                <button
                  onClick={handleUnlockFleetPin}
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    padding: '13px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    backgroundColor: 'var(--cvs-accent-terracotta)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <span>Authorize & Enter Console</span>
                  <Lock size={15} />
                </button>
                <button
                  onClick={() => handleOpenRegister('VEHICLE')}
                  style={{
                    width: '100%',
                    marginTop: '8px',
                    background: 'transparent',
                    border: 'none',
                    fontSize: '0.72rem',
                    color: 'var(--cvs-accent-terracotta)',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  + Provision New Commercial Vehicle
                </button>
              </div>
            </div>
          </div>

          {/* Compliance & Direct URL Footer Notice */}
          <div
            style={{
              marginTop: '40px',
              padding: '16px 20px',
              borderRadius: '16px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--cvs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Shield size={18} style={{ color: '#2e7d44' }} />
              <p style={{ fontSize: '0.75rem', color: 'var(--cvs-text-secondary)' }}>
                Compliant with India's <strong>Digital Personal Data Protection (DPDP) Act 2023</strong> and <strong>AIS-140 Commercial Vehicle Standards</strong>.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <code style={{ fontSize: '0.68rem', backgroundColor: 'var(--cvs-bg-elevated)', padding: '3px 8px', borderRadius: '6px' }}>#/driver</code>
              <code style={{ fontSize: '0.68rem', backgroundColor: 'var(--cvs-bg-elevated)', padding: '3px 8px', borderRadius: '6px' }}>#/passenger</code>
              <code style={{ fontSize: '0.68rem', backgroundColor: 'var(--cvs-bg-elevated)', padding: '3px 8px', borderRadius: '6px' }}>#/fleet</code>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ==========================================================================
  // VIEW 2: ROLE-ISOLATED APPLICATION WORKSPACE (DRIVER, PASSENGER, or FLEET)
  // ==========================================================================
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', background: 'var(--cvs-bg-primary)', color: 'var(--cvs-text-primary)' }}>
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

      {/* ====================================================================
          ROLE-SCOPED LEFT SIDEBAR
          ==================================================================== */}
      <aside
        style={{
          width: sidebarOpen ? '250px' : '0px',
          backgroundColor: 'var(--cvs-sidebar-bg)',
          color: 'var(--cvs-sidebar-text)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: sidebarOpen ? '20px 14px' : '0px',
          flexShrink: 0,
          transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          zIndex: 50,
          overflow: 'hidden',
          boxShadow: sidebarOpen ? '4px 0 16px rgba(0, 0, 0, 0.15)' : 'none',
        }}
        className={`fixed inset-y-0 left-0 md:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Top: Role Identity Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', paddingLeft: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background:
                    authRole === 'DRIVER'
                      ? 'linear-gradient(135deg, #2e7d44, #1b4d29)'
                      : authRole === 'PASSENGER'
                      ? 'linear-gradient(135deg, #2563eb, #1d4ed8)'
                      : 'linear-gradient(135deg, #c05634, #8b3c22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
                }}
              >
                {authRole === 'DRIVER' ? (
                  <Truck size={18} style={{ color: '#ffffff' }} />
                ) : authRole === 'PASSENGER' ? (
                  <Bus size={18} style={{ color: '#ffffff' }} />
                ) : (
                  <LayoutDashboard size={18} style={{ color: '#ffffff' }} />
                )}
              </div>
              <div>
                <h1 style={{ fontSize: '0.94rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em', lineHeight: 1.2 }}>
                  {authRole === 'DRIVER' ? 'Driver Cockpit' : authRole === 'PASSENGER' ? 'Passenger Transit' : 'Fleet Console'}
                </h1>
                <p style={{ fontSize: '0.62rem', color: 'var(--cvs-sidebar-text-muted)', marginTop: '2px' }}>
                  {authRole === 'DRIVER'
                    ? `Bus: ${selectedVehicle}`
                    : authRole === 'PASSENGER'
                    ? 'Route 55 • Jammu ↔ Katra'
                    : 'Transport Authority'}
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

          {/* ================================================================
              ROLE-SCOPED NAVIGATION LINKS (STRICT ISOLATION)
              ================================================================ */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {/* 1. DRIVER-ONLY NAVIGATION */}
            {authRole === 'DRIVER' && (
              <>
                <button
                  onClick={() => {
                    setDriverSubView('COCKPIT');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: driverSubView === 'COCKPIT' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: driverSubView === 'COCKPIT' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: driverSubView === 'COCKPIT' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Gauge size={18} style={{ color: driverSubView === 'COCKPIT' ? '#ffffff' : '#9bb09e' }} />
                  <span>Speed HUD & Curves</span>
                </button>

                <button
                  onClick={() => {
                    setDriverSubView('LOGS');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: driverSubView === 'LOGS' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: driverSubView === 'LOGS' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: driverSubView === 'LOGS' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Shield size={18} style={{ color: driverSubView === 'LOGS' ? '#ffffff' : '#9bb09e' }} />
                  <span>Blackbox Ledger</span>
                </button>

                <button
                  onClick={() => {
                    setDriverSubView('DIAG');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: driverSubView === 'DIAG' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: driverSubView === 'DIAG' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: driverSubView === 'DIAG' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Activity size={18} style={{ color: driverSubView === 'DIAG' ? '#ffffff' : '#9bb09e' }} />
                  <span>IMU Diagnostics</span>
                </button>
              </>
            )}

            {/* 2. PASSENGER-ONLY NAVIGATION */}
            {authRole === 'PASSENGER' && (
              <>
                <button
                  onClick={() => {
                    setPassengerSubView('TRACKER');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: passengerSubView === 'TRACKER' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: passengerSubView === 'TRACKER' ? '#2563eb' : 'transparent',
                    color: passengerSubView === 'TRACKER' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Bus size={18} style={{ color: passengerSubView === 'TRACKER' ? '#ffffff' : '#9bb09e' }} />
                  <span>Live Route Tracker</span>
                </button>

                <button
                  onClick={() => {
                    setPassengerSubView('SEATS');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: passengerSubView === 'SEATS' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: passengerSubView === 'SEATS' ? '#2563eb' : 'transparent',
                    color: passengerSubView === 'SEATS' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Users size={18} style={{ color: passengerSubView === 'SEATS' ? '#ffffff' : '#9bb09e' }} />
                  <span>Cabin Occupancy</span>
                </button>

                <button
                  onClick={() => {
                    setPassengerSubView('FEEDBACK');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: passengerSubView === 'FEEDBACK' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: passengerSubView === 'FEEDBACK' ? '#2563eb' : 'transparent',
                    color: passengerSubView === 'FEEDBACK' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Star size={18} style={{ color: passengerSubView === 'FEEDBACK' ? '#ffffff' : '#9bb09e' }} />
                  <span>Trip Rating & SOS</span>
                </button>
              </>
            )}

            {/* 3. FLEET-ONLY NAVIGATION */}
            {authRole === 'FLEET' && (
              <>
                <button
                  onClick={() => {
                    setFleetSubView('FLEET');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: fleetSubView === 'FLEET' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: fleetSubView === 'FLEET' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: fleetSubView === 'FLEET' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <LayoutDashboard size={18} style={{ color: fleetSubView === 'FLEET' ? '#ffffff' : '#9bb09e' }} />
                  <span>Fleet Overview</span>
                </button>

                <button
                  onClick={() => {
                    setFleetSubView('MAP');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: fleetSubView === 'MAP' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: fleetSubView === 'MAP' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: fleetSubView === 'MAP' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <MapPin size={18} style={{ color: fleetSubView === 'MAP' ? '#ffffff' : '#9bb09e' }} />
                  <span>Live GIS Route Map</span>
                </button>

                <button
                  onClick={() => {
                    setFleetSubView('VERIFY');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: fleetSubView === 'VERIFY' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: fleetSubView === 'VERIFY' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: fleetSubView === 'VERIFY' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <Key size={18} style={{ color: fleetSubView === 'VERIFY' ? '#ffffff' : '#9bb09e' }} />
                  <span>Ledger Verifier</span>
                </button>

                <button
                  onClick={() => {
                    setFleetSubView('REPORTS');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    fontSize: '0.84rem',
                    fontWeight: fleetSubView === 'REPORTS' ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: fleetSubView === 'REPORTS' ? 'var(--cvs-sidebar-active)' : 'transparent',
                    color: fleetSubView === 'REPORTS' ? '#ffffff' : 'var(--cvs-sidebar-text)',
                  }}
                >
                  <FileText size={18} style={{ color: fleetSubView === 'REPORTS' ? '#ffffff' : '#9bb09e' }} />
                  <span>Compliance Reports</span>
                </button>
              </>
            )}
          </nav>
        </div>

        {/* Bottom Actions: Sign Out / Exit Role */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Quick Register / Provision Button */}
          <button
            onClick={() => handleOpenRegister(authRole === 'PASSENGER' ? 'PASSENGER' : authRole === 'DRIVER' ? 'DRIVER' : 'VEHICLE')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '9px 12px',
              borderRadius: '10px',
              fontSize: '0.74rem',
              fontWeight: 700,
              border: '1px dashed #3a5641',
              cursor: 'pointer',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              color: 'var(--cvs-sidebar-text-muted)',
              transition: 'all 0.18s ease',
            }}
          >
            <UserPlus size={14} />
            <span>+ Provision Asset</span>
          </button>

          {/* Exit / Switch Role Button */}
          <button
            onClick={exitToGateway}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '10px 12px',
              borderRadius: '12px',
              fontSize: '0.78rem',
              fontWeight: 700,
              border: '1px solid #3a5641',
              cursor: 'pointer',
              backgroundColor: '#142419',
              color: '#f87171',
              transition: 'all 0.18s ease',
            }}
          >
            <LogOut size={15} />
            <span>{authRole === 'DRIVER' ? 'End Shift / Switch' : authRole === 'FLEET' ? 'Lock Console' : 'Exit Passenger App'}</span>
          </button>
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
            {/* Left: Mobile & Desktop Hamburger Toggle & Page Title */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <button
                onClick={() => setSidebarOpen((prev) => !prev)}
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
                  transition: 'all 0.18s ease',
                }}
                title={sidebarOpen ? 'Collapse navigation sidebar' : 'Expand navigation sidebar'}
                aria-label="Toggle Navigation Sidebar"
              >
                <Menu size={20} />
              </button>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--cvs-text-primary)', lineHeight: 1.2 }}>
                    {headerInfo.title}
                  </h2>
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: headerInfo.badgeBg,
                      color: headerInfo.badgeColor,
                    }}
                  >
                    ● {headerInfo.badge}
                  </span>
                </div>
                <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  {headerInfo.subtitle}
                </p>
              </div>
            </div>

            {/* Right: Notifications, Role Avatar, & Exit Shift Button */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {/* Notification Bell */}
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
                      boxShadow: '0 18px 48px rgba(28, 46, 34, 0.18)',
                      overflow: 'hidden',
                      zIndex: 9999,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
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
                        <h3 style={{ fontSize: '0.9rem', fontWeight: 800 }}>Notifications</h3>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '2px 8px', borderRadius: '100px', backgroundColor: unreadCount > 0 ? '#fee2e2' : '#eaf3ec', color: unreadCount > 0 ? '#c0392b' : '#2e7d44' }}>
                          {unreadCount > 0 ? `${unreadCount} New` : 'All Read'}
                        </span>
                      </div>
                      <button
                        onClick={handleMarkAllRead}
                        style={{ background: 'transparent', border: 'none', color: 'var(--cvs-accent-terracotta)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Mark read
                      </button>
                    </div>

                    <div style={{ maxHeight: '260px', overflowY: 'auto' }}>
                      {filteredNotifications.map((notif) => (
                        <div
                          key={notif.id}
                          style={{
                            padding: '12px 16px',
                            borderBottom: '1px solid var(--cvs-border-subtle)',
                            backgroundColor: !notif.read ? '#fffaf8' : '#ffffff',
                            display: 'flex',
                            gap: '10px',
                          }}
                        >
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: !notif.read ? 'var(--cvs-accent-terracotta)' : 'transparent', marginTop: '5px' }} />
                          <div style={{ flex: 1 }}>
                            <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>{notif.title}</p>
                            <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>{notif.desc}</p>
                            <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>{notif.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* User Profile Pill */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '4px 10px 4px 6px',
                  borderRadius: '100px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                }}
              >
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    backgroundColor:
                      authRole === 'DRIVER'
                        ? '#2e7d44'
                        : authRole === 'PASSENGER'
                        ? '#2563eb'
                        : '#c05634',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                  }}
                >
                  {headerInfo.user.initials}
                </div>
                <div className="hidden sm:block" style={{ textAlign: 'left', lineHeight: 1.15 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>{headerInfo.user.name}</div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>{headerInfo.user.role}</div>
                </div>
              </div>

              {/* Exit Role / Switch Button in Header */}
              <button
                onClick={exitToGateway}
                className="btn btn-ghost"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#c0392b',
                  borderColor: '#fca5a5',
                  backgroundColor: '#fff5f5',
                }}
                title="Exit this role and return to Role Access Gateway"
              >
                <LogOut size={13} />
                <span className="hidden sm:inline">Exit Role</span>
              </button>
            </div>
          </div>
        </header>

        {/* ====================================================================
            ACTIVE ROLE BODY (STRICT ISOLATION)
            ==================================================================== */}
        <main style={{ flex: 1, padding: '20px 24px', maxWidth: '1440px', width: '100%', margin: '0 auto' }}>
          <ErrorBoundary key={authRole}>
            {/* ROLE 1: COMMERCIAL DRIVER */}
            {authRole === 'DRIVER' && (
              <DriverMobileView
                selectedVehicle={selectedVehicle}
                onVehicleChange={setSelectedVehicle}
                activeDriver={driverUser}
                driverSubView={driverSubView}
              />
            )}

            {/* ROLE 2: PUBLIC PASSENGER */}
            {authRole === 'PASSENGER' && (
              <PassengerMobileView
                selectedVehicle={selectedVehicle}
                onVehicleChange={setSelectedVehicle}
                passengerProfile={passengerUser}
                subView={passengerSubView}
              />
            )}

            {/* ROLE 3: FLEET OPERATOR & TRANSPORT AUTHORITY */}
            {authRole === 'FLEET' && (
              <AdminDashboardView
                selectedVehicle={selectedVehicle}
                initialTab={fleetSubView}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>

      {/* ====================================================================
          PIN AUTHENTICATION MODAL FOR FLEET CONSOLE
          ==================================================================== */}
      {showFleetPinModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 26, 19, 0.65)',
            backdropFilter: 'blur(5px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowFleetPinModal(false);
          }}
        >
          <div
            className="cvs-card"
            style={{
              maxWidth: '400px',
              width: '100%',
              padding: '28px',
              borderRadius: '20px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                backgroundColor: '#fee2e2',
                color: 'var(--cvs-accent-terracotta)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <Lock size={26} />
            </div>

            <h3 style={{ fontSize: '1.2rem', fontWeight: 900, marginBottom: '6px' }}>
              Fleet Authority Authentication
            </h3>
            <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)', marginBottom: '20px' }}>
              Access to Fleet Oversight & DPDP Evidence Vault requires authorization.
            </p>

            <form onSubmit={handleUnlockFleetPin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <input
                type="password"
                placeholder="Enter PIN (Demo: 1234)"
                autoFocus
                value={fleetPinInput}
                onChange={(e) => {
                  setFleetPinInput(e.target.value);
                  setFleetPinError(false);
                }}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: `1px solid ${fleetPinError ? '#c0392b' : 'var(--cvs-border)'}`,
                  fontSize: '0.9rem',
                  fontFamily: 'var(--font-mono)',
                  textAlign: 'center',
                  outline: 'none',
                }}
              />

              {fleetPinError && (
                <p style={{ fontSize: '0.7rem', color: '#c0392b', fontWeight: 700 }}>
                  Invalid passcode. Use demo PIN: 1234
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                style={{ padding: '12px', fontSize: '0.86rem', fontWeight: 800, width: '100%' }}
              >
                Authenticate & Unlock
              </button>

              <button
                type="button"
                onClick={handleDemoUnlockFleet}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '0.74rem',
                  color: 'var(--cvs-accent-terracotta)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                One-Click Demo Fast-Unlock (Bypass)
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          UNIVERSAL REGISTRATION MODAL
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
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>Provisioning Hub</h3>
                  <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                    Register Commercial Driver, Fleet Bus, or Passenger Profile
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
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Role Tabs */}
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
                    }}
                  >
                    <Icon size={16} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px 24px' }}>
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
                    <CheckCircle2 size={18} style={{ color: '#2e7d44' }} />
                  ) : (
                    <AlertTriangle size={18} style={{ color: '#c0392b' }} />
                  )}
                  <p style={{ fontSize: '0.78rem', fontWeight: 600, color: regMsg.type === 'success' ? '#2e7d44' : '#c0392b' }}>
                    {regMsg.text}
                  </p>
                </div>
              )}

              {/* Driver Form */}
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

                  <button
                    type="submit"
                    disabled={regStatus === 'SUBMITTING'}
                    className="btn btn-primary"
                    style={{ padding: '12px 20px', fontSize: '0.84rem', fontWeight: 700, marginTop: '8px', width: '100%' }}
                  >
                    {regStatus === 'SUBMITTING' ? 'Registering Driver…' : 'Register & Enter Driver Cockpit'}
                  </button>
                </form>
              )}

              {/* Vehicle Form */}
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
                    style={{ padding: '12px 20px', fontSize: '0.84rem', fontWeight: 700, marginTop: '8px', width: '100%' }}
                  >
                    {regStatus === 'SUBMITTING' ? 'Provisioning Vehicle…' : 'Register Vehicle & Open Console'}
                  </button>
                </form>
              )}

              {/* Passenger Form */}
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

                  <button
                    type="submit"
                    disabled={regStatus === 'SUBMITTING'}
                    className="btn btn-primary"
                    style={{ padding: '12px 20px', fontSize: '0.84rem', fontWeight: 700, marginTop: '8px', width: '100%' }}
                  >
                    {regStatus === 'SUBMITTING' ? 'Saving Profile…' : 'Activate Profile & Open Passenger App'}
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
