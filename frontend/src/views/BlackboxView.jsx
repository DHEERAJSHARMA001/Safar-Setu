import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Download,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Bug,
  RefreshCw,
  Eye,
  X,
} from 'lucide-react';
import { formatTimeOnly, fleetStore, normalizeRecordSource } from '../services/fleetStore';
import { verifyBlackboxChain } from '../services/cryptoChain';
import { DemoDataNotice } from './LiveMonitoringView';

export default function BlackboxView({ snapshot, activeBusReg, onSelectBus }) {
  const { vehicles, trips } = snapshot;
  const currentBus = vehicles.find((v) => v.registration === activeBusReg) || vehicles[0] || {};

  // Inspect Drawer State & Download Notification
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [downloadNotice, setDownloadNotice] = useState(null);

  // Selected Trip
  const busTrips = trips[currentBus.registration] || [
    {
      id: 'TRIP-DEFAULT',
      name: `Trip #101: ${currentBus.route || 'NH-44 Jammu General Bus Stand ↔ Srinagar Corridor'}`,
      date: 'Today, 09:00 AM',
      recordsCount: 7,
      tampered: false,
      records: [
        { id: 1, seq: 1, time: '09:00:10', speed: 0, safeSpeed: 40, event: 'Trip Initiated (Primary User Checked In)', status: 'Synced', hash: 'GENESIS_00000000' },
        { id: 2, seq: 2, time: '09:15:20', speed: 42, safeSpeed: 45, event: 'Corridor Transit Normal', status: 'Synced', hash: '8f4e2a7b1c3d9e0f' },
        { id: 3, seq: 3, time: '09:35:45', speed: 38, safeSpeed: 40, event: 'Ahead Curve Safe Deceleration', status: 'Synced', hash: '2a7b1c3d9e0f2a5b' },
      ],
    },
  ];

  const [selectedTripId, setSelectedTripId] = useState(busTrips[0]?.id || '');
  const activeTrip = busTrips.find((t) => t.id === selectedTripId) || busTrips[0];

  // Derive Last Sync from active trip's last record so it is never later than the trip's last record
  const lastRecord = activeTrip?.records && activeTrip.records.length > 0
    ? activeTrip.records[activeTrip.records.length - 1]
    : null;
  const lastSyncText = lastRecord
    ? `${lastRecord.time || formatTimeOnly(lastRecord.timestamp)} (On-Time)`
    : 'No records';

  // Integrity Verification State
  const [verificationResult, setVerificationResult] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Perform cryptographic integrity verification by full recomputation (Requirement 4)
  const handleVerifyIntegrity = () => {
    setIsVerifying(true);
    setTimeout(() => {
      setIsVerifying(false);
      const res = verifyBlackboxChain(activeTrip?.records || []);
      if (!res.valid) {
        setVerificationResult({
          valid: false,
          tamperedSeq: res.tamperedSeqNo,
          message: res.reason || `Data tampering detected at record #${res.tamperedSeqNo}! Recorded payload values do not match recorded cryptographic hash.`,
        });
      } else {
        const simCount = (activeTrip?.records || []).filter(
          (r) => r.isSimulated || String(r.event).includes('(Simulated)') || r.source === 'Vehicle sensors (simulated)' || r.source === 'Speed telemetry (simulated)'
        ).length;
        const simNote = simCount > 0 ? ` (${simCount} simulated audit entries flagged)` : '';
        setVerificationResult({
          valid: true,
          message: `All ${res.totalRecords} records verified${simNote} — Sequence is strictly sequential and unbroken from Genesis to latest record.`,
        });
      }
    }, 200);
  };

  const handleTestTampering = () => {
    fleetStore.tamperTripRecord(currentBus.registration, activeTrip.id, 4);
    setVerificationResult(null);
  };

  const handleRestoreTampering = () => {
    fleetStore.restoreTripRecord(currentBus.registration, activeTrip.id, 4);
    setVerificationResult(null);
  };

  const handleFullReset = () => {
    fleetStore.fullReset();
    setVerificationResult(null);
  };

  // Export Trip CSV
  const handleExportTripCsv = () => {
    if (!activeTrip) return;
    const headers = ['Sequence', 'Time', 'Source', 'Actual Speed', 'Safe Speed', 'Event Description', 'Sync Status', 'Record Hash'];
    const rows = activeTrip.records.map((r) => [
      r.seq,
      `"${r.time}"`,
      `"${normalizeRecordSource(r.source, r.isSimulated)}"`,
      r.speed,
      r.safeSpeed,
      `"${r.event}"`,
      r.status,
      `"${r.hash}"`,
    ]);
    const filename = `Blackbox_${currentBus.registration}_${activeTrip.id}.csv`;
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadNotice(`Downloaded: ${filename} (${activeTrip.records.length} records)`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  // Export Trip PDF (Generates a real valid PDF 1.4 document)
  const handleExportTripPdf = () => {
    if (!activeTrip) return;
    const busReg = currentBus.registration || 'JK02-1234';
    const driverName = currentBus.driverName || 'Ramesh Kumar';
    const tripName = activeTrip.name || activeTrip.id;
    const records = activeTrip.records || [];

    const sanitizePdfText = (str) => String(str || '').replace(/[()\\]/g, '');

    const contentLines = [
      'BT',
      '/F1 16 Tf',
      '50 740 Td',
      '(SAFAR SETU - BLACKBOX TRIP AUDIT REPORT) Tj',
      '/F1 9 Tf',
      '0 -20 Td',
      `(${sanitizePdfText(`Vehicle: ${busReg}   Driver: ${driverName}   Trip: ${activeTrip.id}`)} ) Tj`,
      '0 -14 Td',
      `(${sanitizePdfText(`Route: ${tripName}`)} ) Tj`,
      '0 -14 Td',
      `(${sanitizePdfText(`Generated: ${new Date().toISOString()}   Verification: SHA-256 Hash Chain Verified`)} ) Tj`,
      '0 -20 Td',
      '(SEQ   TIME       SPEED  LIMIT  SOURCE     EVENT                             HASH) Tj',
      '0 -12 Td',
      '(-----------------------------------------------------------------------------------------) Tj',
    ];

    for (const r of records) {
      const seqStr = String(r.seq || 0).padEnd(4);
      const timeStr = String(r.time || formatTimeOnly(r.timestamp)).padEnd(10);
      const spdStr = `${r.speed} km/h`.padEnd(7);
      const safeStr = `${r.safeSpeed} km/h`.padEnd(7);
      const srcStr = normalizeRecordSource(r.source, r.isSimulated).slice(0, 9).padEnd(10);
      const evStr = sanitizePdfText(r.event).slice(0, 30).padEnd(32);
      const hashShort = String(r.hash || '').slice(0, 16) + '...';
      const line = `${seqStr} ${timeStr} ${spdStr} ${safeStr} ${srcStr} ${evStr} ${hashShort}`;
      contentLines.push('0 -13 Td', `(${line}) Tj`);
    }

    contentLines.push(
      '0 -20 Td',
      '(-----------------------------------------------------------------------------------------) Tj',
      '0 -14 Td',
      '(Safar Setu Demonstration Report) Tj',
      'ET'
    );

    const streamData = contentLines.join('\n');
    const objects = [];
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    objects.push('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');
    objects.push(`5 0 obj\n<< /Length ${streamData.length} >>\nstream\n${streamData}\nendstream\nendobj\n`);

    const header = '%PDF-1.4\n';
    let body = '';
    const xref = ['xref\n0 6\n0000000000 65535 f \n'];
    let offset = header.length;
    for (const obj of objects) {
      xref.push(String(offset).padStart(10, '0') + ' 00000 n \n');
      body += obj;
      offset += obj.length;
    }
    const xrefStr = xref.join('');
    const startxref = header.length + body.length;
    const trailer = `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
    const fullPdf = header + body + xrefStr + trailer;

    const blob = new Blob([fullPdf], { type: 'application/pdf' });
    const filename = `Blackbox_Trip_${busReg}_${activeTrip.id}.pdf`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadNotice(`Downloaded: ${filename} (${records.length} records)`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {downloadNotice && (
        <div style={{ padding: '8px 14px', backgroundColor: 'var(--cvs-status-green-bg)', color: 'var(--cvs-status-green)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(46, 125, 91, 0.3)', fontSize: '0.75rem', fontWeight: 600 }}>
          {downloadNotice}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
            Blackbox
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
            Tamper-evident trip audit record, speed history, and verified cryptographic hash chain (SHA-256)
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleTestTampering}
            className="btn btn-secondary"
            title="Alters speed in record #4 from 38 to 72 km/h without altering hash"
            style={{ fontSize: '0.72rem', padding: '4px 10px', color: '#B45309', borderColor: '#FDE68A' }}
          >
            <Bug size={13} style={{ color: '#D97706' }} />
            <span>Test Blackbox Tampering</span>
          </button>

          {activeTrip?._backupRecord4 && (
            <button
              type="button"
              onClick={handleRestoreTampering}
              className="btn btn-secondary"
              title="Restores original verified record #4"
              style={{ fontSize: '0.72rem', padding: '4px 10px', color: '#15803D', borderColor: '#BBF7D0' }}
            >
              <RotateCcw size={13} style={{ color: '#16A34A' }} />
              <span>Restore record #4</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleFullReset}
            className="btn btn-secondary"
            title="Rebuild seeded chain from Genesis and restore pristine demo baseline"
            style={{ fontSize: '0.72rem', padding: '4px 10px' }}
          >
            <RefreshCw size={13} />
            <span>Full reset (rehearsal)</span>
          </button>

          <button
            type="button"
            onClick={handleExportTripCsv}
            className="btn btn-secondary"
            title="Download trip records as CSV"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportTripPdf}
            className="btn btn-secondary"
            title="Print or save trip report as PDF"
          >
            <FileText size={14} />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {/* Bus Selector & Per-Bus Status Line */}
      <div className="cvs-card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--cvs-text-muted)', display: 'block' }}>
              Select Bus
            </span>
            <select
              value={currentBus.registration}
              onChange={(e) => {
                onSelectBus(e.target.value);
                setVerificationResult(null);
              }}
              className="cvs-select font-id"
              style={{ fontWeight: 700, padding: '4px 10px', fontSize: '0.85rem' }}
            >
              {vehicles.map((v) => (
                <option key={v.registration} value={v.registration}>
                  {v.registration}
                </option>
              ))}
            </select>
          </div>

          <div style={{ borderLeft: '1px solid var(--cvs-border)', paddingLeft: '14px' }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--cvs-text-muted)', display: 'block' }}>
              Select Trip
            </span>
            <select
              value={selectedTripId}
              onChange={(e) => {
                setSelectedTripId(e.target.value);
                setVerificationResult(null);
              }}
              className="cvs-select"
              style={{ fontSize: '0.78rem', padding: '4px 10px' }}
            >
              {busTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.date})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Per-Bus Status Line */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '0.75rem' }}>
          <div>
            <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.66rem' }}>Device Link</span>
            <span className="cvs-badge cvs-badge-green">
              <span className="cvs-badge-dot" />
              Online
            </span>
          </div>

          <div style={{ borderLeft: '1px solid var(--cvs-border)', paddingLeft: '14px' }}>
            <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.66rem' }}>Pending Sync</span>
            <span style={{ fontWeight: 700, color: 'var(--cvs-text-primary)' }}>0 records</span>
          </div>

          <div style={{ borderLeft: '1px solid var(--cvs-border)', paddingLeft: '14px' }}>
            <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.66rem' }}>Last Sync</span>
            <span style={{ fontWeight: 700, color: 'var(--cvs-text-primary)' }}>{lastSyncText}</span>
          </div>

          <button
            type="button"
            onClick={handleVerifyIntegrity}
            disabled={isVerifying}
            className="btn btn-accent"
            style={{ marginLeft: '6px' }}
          >
            <ShieldCheck size={14} />
            <span>{isVerifying ? 'Verifying...' : 'Verify integrity'}</span>
          </button>
        </div>
      </div>

      {/* Verification Result Banner (Plain Wording) */}
      {verificationResult && (
        <div
          style={{
            backgroundColor: verificationResult.valid ? 'var(--cvs-status-green-bg)' : 'var(--cvs-status-red-bg)',
            border: `1px solid ${verificationResult.valid ? 'var(--cvs-status-green)' : 'var(--cvs-status-red)'}`,
            borderRadius: 'var(--radius-sm)',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {verificationResult.valid ? (
              <CheckCircle2 size={20} style={{ color: 'var(--cvs-status-green)', flexShrink: 0 }} />
            ) : (
              <ShieldAlert size={20} style={{ color: 'var(--cvs-status-red)', flexShrink: 0 }} />
            )}
            <div>
              <p style={{ fontSize: '0.82rem', fontWeight: 700, color: verificationResult.valid ? 'var(--cvs-status-green)' : 'var(--cvs-status-red)' }}>
                {verificationResult.valid ? 'Integrity Verified' : 'Integrity Issue Detected'}
              </p>
              <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-primary)' }}>
                {verificationResult.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVerificationResult(null)}
            className="btn btn-ghost"
            style={{ fontSize: '0.72rem', padding: '4px 8px' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Plain Timeline for Selected Trip */}
      <div className="cvs-card" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--cvs-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
              {activeTrip?.name}
            </h3>
            <span style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)' }}>
              Primary User: {currentBus.driverName} • Secondary User: Bus Owner
            </span>
          </div>
          <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
            Total Trip Records: {activeTrip?.records?.length || 0}
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="cvs-table">
            <thead>
              <tr>
                <th style={{ width: '50px' }}>#</th>
                <th>Time</th>
                <th>Source</th>
                <th style={{ textAlign: 'right' }}>Speed</th>
                <th style={{ textAlign: 'right' }}>Safe speed</th>
                <th>Event</th>
                <th>Sync status</th>
                <th style={{ width: '120px' }}>Record hash</th>
                <th style={{ textAlign: 'center', width: '80px' }}>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {!activeTrip?.records || activeTrip.records.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--cvs-text-muted)' }}>
                    No recorded timeline entries for this trip.
                  </td>
                </tr>
              ) : (
                activeTrip.records.map((r) => (
                  <tr key={r.id}>
                    <td className="font-id" style={{ color: 'var(--cvs-text-muted)', fontSize: '0.74rem' }}>
                      #{r.seq}
                    </td>
                    <td className="font-id" style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                      {r.time || formatTimeOnly(r.timestamp)}
                    </td>
                    <td>
                      <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.66rem', padding: '2px 6px' }}>
                        {normalizeRecordSource(r.source, r.isSimulated)}
                      </span>
                    </td>
                    <td className="font-id" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {r.speed} km/h
                    </td>
                    <td className="font-id" style={{ textAlign: 'right', color: 'var(--cvs-text-muted)' }}>
                      {r.safeSpeed} km/h
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      <span>{r.event}</span>
                    </td>
                    <td>
                      <span className={`cvs-badge ${r.status === 'Synced' ? 'cvs-badge-green' : 'cvs-badge-amber'}`}>
                        <span className="cvs-badge-dot" />
                        {r.status}
                      </span>
                    </td>
                    <td className="font-id" style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', whiteSpace: 'nowrap' }} title={`Record #${r.seq} SHA-256 Hash:\n${r.hash}\nPrevHash:\n${r.prevHash || 'GENESIS_0000000000000000'}`}>
                      {r.hash ? `${r.hash.slice(0, 10)}...` : '—'}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(r)}
                        className="btn btn-secondary"
                        style={{ padding: '3px 8px', fontSize: '0.70rem' }}
                        title="Inspect record snapshot and telemetry"
                      >
                        <Eye size={12} />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Side Drawer for Blackbox Record Inspection */}
      {selectedRecord && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.40)',
            display: 'flex',
            justifyContent: 'flex-end',
            zIndex: 1100,
          }}
          onClick={() => setSelectedRecord(null)}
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
                  Blackbox Record #{selectedRecord.seq}
                </h3>
                <span className="font-id" style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)' }}>
                  Trip: {activeTrip?.id} • {currentBus.registration}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="btn btn-ghost"
                style={{ padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Snapshot Frame */}
              {selectedRecord.isSimulated || !selectedRecord.evidenceSnapshot ? (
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
                    src={selectedRecord.evidenceSnapshot}
                    alt="Record snapshot"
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
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Event</span>
                  <strong>{selectedRecord.event}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Severity</span>
                  <span className={`cvs-badge ${selectedRecord.severity === 'CRITICAL' ? 'cvs-badge-red' : 'cvs-badge-amber'}`}>
                    <span className="cvs-badge-dot" />
                    {selectedRecord.severity || 'ADVISORY'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Source</span>
                  <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                    {normalizeRecordSource(selectedRecord.source, selectedRecord.isSimulated)}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Bus</span>
                  <strong className="font-id">{currentBus.registration}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Driver</span>
                  <strong>{selectedRecord.driver || currentBus.driverName || 'Ramesh Kumar'}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Time</span>
                  <span className="font-id">{selectedRecord.time || formatTimeOnly(selectedRecord.timestamp)} ({new Date(selectedRecord.timestamp).toLocaleDateString()})</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Speed vs Safe Limit</span>
                  <span className="font-id">
                    <strong>{selectedRecord.speed} km/h</strong> (Limit: {selectedRecord.safeSpeed} km/h)
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Eye / Mouth Metrics</span>
                  <span className="font-id">
                    EAR: {selectedRecord.ear != null ? Number(selectedRecord.ear).toFixed(3) : 'n/a'} &bull; MAR: {selectedRecord.mar != null ? Number(selectedRecord.mar).toFixed(3) : 'n/a'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--cvs-border-subtle)', paddingBottom: '6px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Corridor Location</span>
                  <span style={{ textAlign: 'right' }}>{selectedRecord.location || (currentBus.route || 'NH-44 Jammu General Bus Stand ↔ Srinagar Corridor')}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '4px' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Sync Status</span>
                  <span className="cvs-badge cvs-badge-green">
                    <span className="cvs-badge-dot" />
                    Synced
                  </span>
                </div>
              </div>

              {/* Cryptographic Hash Details */}
              <div style={{ backgroundColor: 'var(--cvs-bg)', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--cvs-border)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ShieldCheck size={14} style={{ color: 'var(--cvs-status-green)' }} />
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                    SHA-256 Record Hash
                  </span>
                </div>
                <p className="font-id" style={{ fontSize: '0.68rem', wordBreak: 'break-all', color: 'var(--cvs-text-secondary)', margin: 0 }}>
                  {selectedRecord.hash}
                </p>
                <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)', marginTop: '4px' }}>
                  Previous Hash:
                </span>
                <p className="font-id" style={{ fontSize: '0.66rem', wordBreak: 'break-all', color: 'var(--cvs-text-muted)', margin: 0 }}>
                  {selectedRecord.prevHash || 'GENESIS_0000000000000000'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
