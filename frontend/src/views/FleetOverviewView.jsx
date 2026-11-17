import React, { useState } from 'react';
import {
  Bus,
  Activity,
  AlertTriangle,
  Award,
  Search,
  Plus,
  Download,
  Eye,
  MapPin,
  X,
  Check,
} from 'lucide-react';
import LiveMap from '../components/LiveMap';
import { fleetStore, getScoreColor } from '../services/fleetStore';
import { DemoDataNotice } from './LiveMonitoringView';

export default function FleetOverviewView({ snapshot, onNavigateToLive, onSelectBus }) {
  const { counts, vehicles, drivers, events } = snapshot;
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedMapBus, setSelectedMapBus] = useState(vehicles[0] || null);
  const [downloadNotice, setDownloadNotice] = useState(null);

  // Derive KPI values directly from counts (single source of truth synchronized with Drivers and Events)
  const totalBuses = counts?.totalBuses ?? vehicles.length;
  const activeBuses = counts?.activeBuses ?? vehicles.filter((v) => v.status === 'ACTIVE').length;
  const averageSafetyScore = counts?.averageScore != null
    ? Number(counts.averageScore).toFixed(1)
    : (vehicles.filter((v) => v.score != null).length > 0
        ? (vehicles.filter((v) => v.score != null).reduce((acc, s) => acc + s.score, 0) / vehicles.filter((v) => v.score != null).length).toFixed(1)
        : '100.0');
  // Define "Open alerts" as unacknowledged events and compute it from the Events data
  const openAlerts = counts?.openAlerts ?? (events || []).filter((e) => !e.acknowledged).length;

  // Add Bus Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newReg, setNewReg] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newCapacity, setNewCapacity] = useState('32');
  const [newDriverName, setNewDriverName] = useState(drivers[0]?.name || 'Ramesh Kumar');

  // Filtered vehicles
  const filteredVehicles = vehicles.filter((v) => {
    const matchesSearch =
      v.registration.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.driverName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (v.route && v.route.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStatus =
      statusFilter === 'ALL' || v.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Handle Export CSV
  const handleExportCsv = () => {
    const headers = ['Registration', 'Model', 'Driver', 'Status', 'Route', 'Capacity', 'Occupancy', 'Safety Score', 'Last Seen'];
    const rows = vehicles.map((v) => [
      v.registration,
      `"${v.model || '—'}"`,
      `"${v.driverName || '—'}"`,
      v.status,
      `"${v.route || '—'}"`,
      v.capacity || '—',
      v.occupancy || '—',
      v.score != null ? v.score : '—',
      `"${v.lastSeen || '—'}"`,
    ]);
    const filename = `Safar_Setu_Fleet_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadNotice(`Downloaded: ${filename} (${vehicles.length} vehicles)`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  // Handle Add Bus Submission
  const handleAddBusSubmit = (e) => {
    e.preventDefault();
    if (!newReg.trim()) return;
    fleetStore.addBus({
      registration: newReg,
      model: newModel,
      capacity: Number(newCapacity) || 32,
      driverName: newDriverName,
      status: 'ACTIVE',
    });
    setShowAddModal(false);
    setNewReg('');
    setNewModel('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {downloadNotice && (
        <div style={{ padding: '8px 14px', backgroundColor: 'var(--cvs-status-green-bg)', color: 'var(--cvs-status-green)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(46, 125, 91, 0.3)', fontSize: '0.75rem', fontWeight: 600 }}>
          {downloadNotice}
        </div>
      )}

      {/* Page Title & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
            Fleet Overview
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
            Real-time commercial fleet telemetry, safety tracking, and active operations
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn btn-secondary"
            title="Download fleet vehicle data as CSV"
          >
            <Download size={14} />
            <span>Export report</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="btn btn-accent"
            title="Register a new commercial vehicle"
          >
            <Plus size={14} />
            <span>Add bus</span>
          </button>
        </div>
      </div>

      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {/* 4 Primary KPI Cards (Consistent single data source) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
        {/* Card 1: Total Buses */}
        <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '8px', backgroundColor: 'var(--cvs-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--cvs-primary)' }}>
            <Bus size={20} />
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--cvs-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total buses
            </span>
            <p className="font-id" style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--cvs-text-primary)', lineHeight: 1.2 }}>
              {totalBuses}
            </p>
          </div>
        </div>

        {/* Card 2: Active Now */}
        <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '8px', backgroundColor: 'var(--cvs-status-green-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--cvs-status-green)' }}>
            <Activity size={20} />
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--cvs-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Active now
            </span>
            <p className="font-id" style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--cvs-status-green)', lineHeight: 1.2 }}>
              {activeBuses}
            </p>
          </div>
        </div>

        {/* Card 3: Average Safety Score */}
        <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '8px', backgroundColor: '#FEF8ED', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#D9962B' }}>
            <Award size={20} />
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--cvs-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Average safety score
            </span>
            <p className="font-id" style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--cvs-text-primary)', lineHeight: 1.2 }}>
              {averageSafetyScore} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>/ 100</span>
            </p>
          </div>
        </div>

        {/* Card 4: Open Alerts */}
        <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '8px', backgroundColor: openAlerts > 0 ? 'var(--cvs-status-red-bg)' : 'var(--cvs-status-green-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: openAlerts > 0 ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)' }}>
            <AlertTriangle size={20} />
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--cvs-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Open alerts
            </span>
            <p className="font-id" style={{ fontSize: '1.5rem', fontWeight: 800, color: openAlerts > 0 ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)', lineHeight: 1.2 }}>
              {openAlerts}
            </p>
            <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
              Unacknowledged events
            </span>
          </div>
        </div>
      </div>

      {/* Two Columns: Left Table + Right Map (alignItems: start prevents blank gap in table card) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: '18px', alignItems: 'start' }}>
        {/* Left Column: Search & Fleet Table */}
        <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
              Registered Fleet
            </h3>
            <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Commercial vehicle telematics, driver assignments, and live status
            </p>
          </div>

          {/* Table Header Filter Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--cvs-text-muted)' }} />
              <input
                type="text"
                placeholder="Search bus, driver, or route..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="cvs-input"
                style={{ width: '100%', paddingLeft: '32px' }}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="cvs-select"
              style={{ width: '130px' }}
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Only</option>
              <option value="IDLE">Idle Only</option>
            </select>
          </div>

          {/* Vehicle Table */}
          <div style={{ overflowX: 'auto' }}>
            <table className="cvs-table">
              <thead>
                <tr>
                  <th>Bus</th>
                  <th>Driver</th>
                  <th>Status</th>
                  <th>Last seen</th>
                  <th style={{ textAlign: 'right' }}>Safety score</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--cvs-text-muted)' }}>
                      No commercial vehicles found matching "{searchTerm}".
                    </td>
                  </tr>
                ) : (
                  filteredVehicles.map((v) => {
                    const isSelected = selectedMapBus?.registration === v.registration;
                    return (
                      <tr
                        key={v.registration}
                        onClick={() => setSelectedMapBus(v)}
                        style={{
                          backgroundColor: isSelected ? 'var(--cvs-primary-light)' : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                          {v.registration}
                        </td>
                        <td style={{ color: 'var(--cvs-text-secondary)' }}>
                          {v.driverName || '—'}
                        </td>
                        <td>
                          {v.status === 'ACTIVE' ? (
                            <span className="cvs-badge cvs-badge-green">
                              <span className="cvs-badge-dot" />
                              Active
                            </span>
                          ) : (
                            <span className="cvs-badge cvs-badge-amber">
                              <span className="cvs-badge-dot" />
                              Idle
                            </span>
                          )}
                        </td>
                        <td style={{ color: 'var(--cvs-text-muted)', fontSize: '0.76rem' }}>
                          {v.lastSeen || '—'}
                        </td>
                        <td className="font-id" style={{ textAlign: 'right', fontWeight: 800 }}>
                          <span style={{ color: getScoreColor(v.score) }}>
                            {v.score != null ? v.score : '—'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onSelectBus) onSelectBus(v.registration);
                              if (onNavigateToLive) onNavigateToLive(v.registration);
                            }}
                            className="btn btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                            title={`Open live telemetry monitoring for ${v.registration}`}
                          >
                            <Eye size={12} />
                            <span>View live</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Small Score Legend Under Table */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', paddingTop: '10px', marginTop: '4px', borderTop: '1px solid var(--cvs-border-subtle)', fontSize: '0.72rem', color: 'var(--cvs-text-muted)', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>Score Legend:</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-green)' }} />
              <span>≥ 90 Good</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-amber)' }} />
              <span>75 – 89 Fair</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-red)' }} />
              <span>&lt; 75 Poor</span>
            </span>
          </div>
        </div>

        {/* Right Column: Free OpenStreetMap Leaflet Map */}
        <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px', height: '100%' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MapPin size={16} style={{ color: 'var(--cvs-primary)' }} />
                <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
                  Live Corridor Map (OpenStreetMap)
                </h3>
              </div>
              {selectedMapBus && (
                <span className="font-id" style={{ fontSize: '0.74rem', color: 'var(--cvs-text-secondary)', fontWeight: 600 }}>
                  Focused: {selectedMapBus.registration}
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Click a bus in the table to center and inspect live telematics
            </p>
          </div>

          {/* Leaflet Map Container: fills height with no blank gap */}
          <div style={{ flex: 1, minHeight: '440px', borderRadius: 'var(--radius-sm)', overflow: 'hidden', border: '1px solid var(--cvs-border)' }}>
            <LiveMap
              mode="fleet"
              zoom={9}
              vehicles={filteredVehicles.map((v) => ({
                registration: v.registration,
                lat: v.lat || 33.08415,
                lon: v.lon || 75.32612,
                speed: v.speed || 0,
                status: v.status,
                driverName: v.driverName,
              }))}
              selectedVehicleReg={selectedMapBus?.registration}
              onVehicleClick={(veh) => {
                const found = vehicles.find((v) => v.registration === veh.registration);
                if (found) setSelectedMapBus(found);
              }}
              height="100%"
            />
          </div>
        </div>
      </div>

      {/* Add Bus Modal */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div className="cvs-card" style={{ width: '100%', maxWidth: '440px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Add Commercial Vehicle
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="btn btn-ghost"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddBusSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Vehicle Plate / Registration *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. JK02-9999"
                  value={newReg}
                  onChange={(e) => setNewReg(e.target.value)}
                  className="cvs-input font-id"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Model / Make
                </label>
                <input
                  type="text"
                  placeholder="e.g. Tata Marcopolo 32-Seater"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  className="cvs-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Permitted Capacity
                  </label>
                  <input
                    type="number"
                    min="10"
                    max="80"
                    value={newCapacity}
                    onChange={(e) => setNewCapacity(e.target.value)}
                    className="cvs-input font-id"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Assigned Driver
                  </label>
                  <select
                    value={newDriverName}
                    onChange={(e) => setNewDriverName(e.target.value)}
                    className="cvs-select"
                    style={{ width: '100%' }}
                  >
                    {drivers.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-accent"
                >
                  <Check size={14} />
                  <span>Register Vehicle</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
