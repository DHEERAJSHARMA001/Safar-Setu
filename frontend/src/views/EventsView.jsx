import React, { useState } from 'react';
import {
  Filter,
  Download,
  Eye,
  X,
  AlertTriangle,
  Clock,
  MapPin,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import {
  CANONICAL_EVENT_TYPES,
  formatEventType,
  getSeverityForEventType,
  formatTimeOnly,
  fleetStore,
  normalizeRecordSource,
} from '../services/fleetStore';
import { DemoDataNotice } from './LiveMonitoringView';

export default function EventsView({ snapshot }) {
  const { events, vehicles, drivers } = snapshot;

  // Filter States
  const [selectedBus, setSelectedBus] = useState('ALL');
  const [selectedDriver, setSelectedDriver] = useState('ALL');
  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedSeverity, setSelectedSeverity] = useState('ALL');
  const [dateRange, setDateRange] = useState('ALL');

  // Side Drawer for Evidence
  const [evidenceDrawerEvent, setEvidenceDrawerEvent] = useState(null);
  const [downloadNotice, setDownloadNotice] = useState(null);

  // Available event types per canonical specification (One display name & one severity rule per type)
  const eventTypes = CANONICAL_EVENT_TYPES;

  // Filtering Logic (Ensures one display name and one severity rule per type)
  const normalizedEvents = (events || []).map((ev) => {
    const canonicalType = formatEventType(ev.type);
    const canonicalSeverity = getSeverityForEventType(canonicalType);
    return {
      ...ev,
      type: canonicalType,
      severity: canonicalSeverity,
    };
  });

  const filteredEvents = normalizedEvents
    .filter((ev) => {
      if (selectedBus !== 'ALL' && ev.bus !== selectedBus) return false;
      if (selectedDriver !== 'ALL' && ev.driver !== selectedDriver) return false;
      if (selectedType !== 'ALL' && ev.type.toLowerCase() !== selectedType.toLowerCase()) return false;
      if (selectedSeverity !== 'ALL' && ev.severity !== selectedSeverity) return false;

      if (dateRange !== 'ALL') {
        const evDate = new Date(ev.timestamp);
        const now = new Date();
        if (dateRange === 'TODAY') {
          if (evDate.toDateString() !== now.toDateString()) return false;
        } else if (dateRange === '7D') {
          const diffDays = (now - evDate) / (1000 * 60 * 60 * 24);
          if (diffDays > 7) return false;
        }
      }
      return true;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Export CSV
  const handleExportCsv = () => {
    const headers = ['Time', 'Bus', 'Driver', 'Source', 'Type', 'Severity', 'Location', 'Speed Actual', 'Speed Safe', 'Details', 'Record Hash'];
    const rows = filteredEvents.map((ev) => [
      `"${ev.timestamp}"`,
      `"${ev.bus}"`,
      `"${ev.driver || '—'}"`,
      `"${ev.source || 'Driver CAM-01'}"`,
      `"${ev.type}"`,
      `"${ev.severity}"`,
      `"${ev.location || '—'}"`,
      ev.speedActual != null ? ev.speedActual : '—',
      ev.speedSafe != null ? ev.speedSafe : '—',
      `"${(ev.details || '').replace(/"/g, '""')}"`,
      `"${ev.recordHash || '—'}"`,
    ]);

    const filename = `Safar_Setu_Events_${new Date().toISOString().slice(0, 10)}.csv`;
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadNotice(`Downloaded: ${filename} (${filteredEvents.length} rows)`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
      {downloadNotice && (
        <div style={{ padding: '8px 14px', backgroundColor: 'var(--cvs-status-green-bg)', color: 'var(--cvs-status-green)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(46, 125, 91, 0.3)', fontSize: '0.75rem', fontWeight: 600 }}>
          {downloadNotice}
        </div>
      )}

      {/* Page Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
            Events
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
            Audited log of debounced driver safety infractions, curve overspeeds, and saloon alerts
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className={`cvs-badge ${(snapshot.counts?.openAlerts ?? 0) > 0 ? 'cvs-badge-red' : 'cvs-badge-green'}`} style={{ fontSize: '0.78rem', padding: '5px 12px' }}>
            <span className="cvs-badge-dot" />
            {snapshot.counts?.openAlerts ?? (events || []).filter((e) => !e.acknowledged).length} Open Alerts
          </span>

          <button
            type="button"
            onClick={handleExportCsv}
            className="btn btn-secondary"
            title="Export filtered events as CSV"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {/* Filter Bar */}
      <div className="cvs-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-muted)', fontSize: '0.74rem', fontWeight: 600 }}>
          <Filter size={14} />
          <span>Filters:</span>
        </div>

        {/* Bus Filter */}
        <select
          value={selectedBus}
          onChange={(e) => setSelectedBus(e.target.value)}
          className="cvs-select font-id"
          style={{ fontSize: '0.76rem' }}
        >
          <option value="ALL">All Buses</option>
          {vehicles.map((v) => (
            <option key={v.registration} value={v.registration}>
              {v.registration}
            </option>
          ))}
        </select>

        {/* Driver Filter */}
        <select
          value={selectedDriver}
          onChange={(e) => setSelectedDriver(e.target.value)}
          className="cvs-select"
          style={{ fontSize: '0.76rem' }}
        >
          <option value="ALL">All Drivers</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>

        {/* Type Filter */}
        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="cvs-select"
          style={{ fontSize: '0.76rem' }}
        >
          <option value="ALL">All Infraction Types</option>
          {eventTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        {/* Severity Filter */}
        <select
          value={selectedSeverity}
          onChange={(e) => setSelectedSeverity(e.target.value)}
          className="cvs-select"
          style={{ fontSize: '0.76rem' }}
        >
          <option value="ALL">All Severities</option>
          <option value="CRITICAL">Critical Only</option>
          <option value="ADVISORY">Advisory Only</option>
        </select>

        {/* Date Range Filter */}
        <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className="cvs-select"
          style={{ fontSize: '0.76rem' }}
        >
          <option value="ALL">All Time</option>
          <option value="TODAY">Today</option>
          <option value="7D">Past 7 Days</option>
        </select>

        {(selectedBus !== 'ALL' || selectedDriver !== 'ALL' || selectedType !== 'ALL' || selectedSeverity !== 'ALL' || dateRange !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setSelectedBus('ALL');
              setSelectedDriver('ALL');
              setSelectedType('ALL');
              setSelectedSeverity('ALL');
              setDateRange('ALL');
            }}
            className="btn btn-ghost"
            style={{ fontSize: '0.72rem', padding: '4px 8px' }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Events Table */}
      <div className="cvs-card" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 18px 12px 18px', borderBottom: '1px solid var(--cvs-border-subtle)' }}>
          <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
            Audited Safety Events
          </h3>
          <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
            Filterable timeline of edge-arbitrated safety infractions and sensor alerts
          </p>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="cvs-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Bus</th>
                <th>Driver</th>
                <th>Source</th>
                <th>Type</th>
                <th>Severity</th>
                <th>Location</th>
                <th style={{ textAlign: 'center' }}>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--cvs-text-muted)' }}>
                    No events found matching the active filter criteria.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="font-id" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                      {formatTimeOnly(ev.timestamp)}
                    </td>
                    <td className="font-id" style={{ fontWeight: 700 }}>
                      {ev.bus}
                    </td>
                    <td style={{ color: 'var(--cvs-text-secondary)' }}>
                      {ev.driver || '—'}
                    </td>
                    <td>
                      <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.66rem', padding: '2px 6px' }}>
                        {normalizeRecordSource(ev.source, ev.isSimulated)}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      <span>{ev.type}</span>
                    </td>
                    <td>
                      <span className={`cvs-badge ${ev.severity === 'CRITICAL' ? 'cvs-badge-red' : ev.severity === 'ADVISORY' ? 'cvs-badge-amber' : 'cvs-badge-green'}`}>
                        <span className="cvs-badge-dot" />
                        {ev.severity}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.76rem', color: 'var(--cvs-text-muted)' }}>
                      {ev.location || '—'}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setEvidenceDrawerEvent(ev)}
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        >
                          <Eye size={12} />
                          <span>Inspect</span>
                        </button>
                        {!ev.acknowledged ? (
                          <button
                            type="button"
                            onClick={() => fleetStore.acknowledgeEvent(ev.id)}
                            className="btn btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.72rem', color: 'var(--cvs-status-amber)' }}
                            title="Mark as acknowledged (decrements Open alerts)"
                          >
                            Ack
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.68rem', color: 'var(--cvs-status-green)', fontWeight: 600 }}>
                            Ack'd
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Side Drawer for Evidence */}
      {evidenceDrawerEvent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.40)',
            display: 'flex',
            justifyContent: 'flex-end',
            zIndex: 1100,
          }}
          onClick={() => setEvidenceDrawerEvent(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '460px',
              height: '100%',
              backgroundColor: '#FFFFFF',
              boxShadow: '-4px 0 24px rgba(0, 0, 0, 0.15)',
              display: 'flex',
              flexDirection: 'column',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--cvs-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  Event Evidence Details
                </h3>
                <span className="font-id" style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)' }}>
                  ID: {evidenceDrawerEvent.id}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceDrawerEvent(null)}
                className="btn btn-ghost"
                style={{ padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Evidence Snapshot Frame */}
              {evidenceDrawerEvent.isSimulated || !evidenceDrawerEvent.evidenceSnapshot ? (
                <div style={{ width: '100%', height: '200px', backgroundColor: '#1A202C', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.82rem', gap: '8px' }}>
                  <AlertTriangle size={32} style={{ color: '#64748b' }} />
                  <span>No snapshot (simulated)</span>
                </div>
              ) : (
                <div style={{ width: '100%', height: '200px', backgroundColor: '#000000', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
                  <div style={{ position: 'absolute', top: '8px', left: '8px', zIndex: 2 }}>
                    <span className="cvs-badge cvs-badge-red font-id">
                      RECORDED EVIDENCE SNAPSHOT
                    </span>
                  </div>
                  <div style={{ position: 'absolute', bottom: '8px', right: '8px', zIndex: 2, fontSize: '0.62rem', color: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.6)', padding: '2px 6px', borderRadius: '4px' }}>
                    Demo footage
                  </div>
                  <img
                    src={evidenceDrawerEvent.evidenceSnapshot}
                    alt="Evidence frame"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    onError={(e) => {
                      e.target.style.display = 'none';
                    }}
                  />
                </div>
              )}

              {/* Data Breakdown Table */}
              <div style={{ border: '1px solid var(--cvs-border)', borderRadius: 'var(--radius-sm)', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.80rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Event Type</span>
                  <strong>{evidenceDrawerEvent.type}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Severity Level</span>
                  <span className={`cvs-badge ${evidenceDrawerEvent.severity === 'CRITICAL' ? 'cvs-badge-red' : 'cvs-badge-amber'}`}>
                    <span className="cvs-badge-dot" />
                    {evidenceDrawerEvent.severity}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Source</span>
                  <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                    {normalizeRecordSource(evidenceDrawerEvent.source, evidenceDrawerEvent.isSimulated)}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Vehicle Plate</span>
                  <strong className="font-id">{evidenceDrawerEvent.bus}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Primary User (Driver)</span>
                  <strong>{evidenceDrawerEvent.driver || '—'}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Recorded Timestamp</span>
                  <span className="font-id">{formatTimeOnly(evidenceDrawerEvent.timestamp)} ({new Date(evidenceDrawerEvent.timestamp).toLocaleDateString()})</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Speed vs Safe Speed</span>
                  <span className="font-id">
                    <strong>{evidenceDrawerEvent.speedActual} km/h</strong> (Limit: {evidenceDrawerEvent.speedSafe} km/h)
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Eye / Mouth Metrics</span>
                  <span className="font-id">
                    EAR: {evidenceDrawerEvent.ear != null ? Number(evidenceDrawerEvent.ear).toFixed(3) : 'n/a'} &bull; MAR: {evidenceDrawerEvent.mar != null ? Number(evidenceDrawerEvent.mar).toFixed(3) : 'n/a'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Corridor Location</span>
                  <span style={{ textAlign: 'right' }}>{evidenceDrawerEvent.location || '—'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '4px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Sync Status</span>
                  <span className="cvs-badge cvs-badge-green">
                    <span className="cvs-badge-dot" />
                    Synced to Server
                  </span>
                </div>
              </div>

              {/* Cryptographic Blackbox Hash */}
              <div style={{ backgroundColor: 'var(--cvs-bg)', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--cvs-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <ShieldCheck size={14} style={{ color: 'var(--cvs-status-green)' }} />
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                    Blackbox Record Hash (SHA-256)
                  </span>
                </div>
                <p className="font-id" style={{ fontSize: '0.68rem', wordBreak: 'break-all', color: 'var(--cvs-text-secondary)', lineHeight: 1.4 }}>
                  {evidenceDrawerEvent.recordHash}
                </p>
              </div>

              {!evidenceDrawerEvent.acknowledged ? (
                <button
                  type="button"
                  onClick={() => {
                    fleetStore.acknowledgeEvent(evidenceDrawerEvent.id);
                    setEvidenceDrawerEvent({ ...evidenceDrawerEvent, acknowledged: true });
                  }}
                  className="btn btn-accent"
                  style={{ width: '100%', marginTop: '8px' }}
                >
                  <CheckCircle2 size={14} />
                  <span>Acknowledge this safety infraction</span>
                </button>
              ) : (
                <div style={{ textAlign: 'center', padding: '8px', fontSize: '0.74rem', color: 'var(--cvs-status-green)', fontWeight: 600 }}>
                  ✓ Acknowledged by Fleet Controller
                </div>
              )}

              <button
                type="button"
                onClick={() => setEvidenceDrawerEvent(null)}
                className="btn btn-secondary"
                style={{ width: '100%', marginTop: '4px' }}
              >
                Close Evidence Drawer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
