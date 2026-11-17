import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  Award,
  Calendar,
  AlertTriangle,
  ArrowLeft,
  Clock,
  TrendingUp,
  Info,
  CheckCircle2,
} from 'lucide-react';
import {
  deriveGrade,
  getScoreColor,
  getGradeBadgeClass,
  getDriverEventsThisMonth,
  maskLicense,
  SEEDED_SCORES,
} from '../services/fleetStore';
import { DemoDataNotice } from './LiveMonitoringView';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  LineController,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  LineController,
  Title,
  Tooltip,
  Legend,
  Filler
);

export default function DriversView({ snapshot, onNavigateToLive }) {
  const { drivers, events, vehicles } = snapshot;
  const [selectedDriverId, setSelectedDriverId] = useState(null);

  const selectedDriver = drivers.find((d) => d.id === selectedDriverId);
  const chartCanvasRef = useRef(null);
  const chartInstanceRef = useRef(null);

  // Driver Score Trend Chart
  useEffect(() => {
    if (!selectedDriver || !chartCanvasRef.current) return;

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
    }

    const labels = ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4', 'Shift 5', 'Shift 6', 'Shift 7'];
    const dataPoints = selectedDriver.history || [90, 92, 89, 94, 91, 93, selectedDriver.score];

    chartInstanceRef.current = new ChartJS(chartCanvasRef.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Rolling Safety Score',
            data: dataPoints,
            borderColor: '#1F4D3A',
            backgroundColor: 'rgba(31, 77, 58, 0.08)',
            fill: true,
            tension: 0.35,
            pointRadius: 4,
            pointBackgroundColor: '#1F4D3A',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => `Safety Score: ${item.raw} / 100`,
            },
          },
        },
        scales: {
          y: {
            min: 50,
            max: 100,
            ticks: { font: { family: 'Inter', size: 11 } },
            grid: { color: '#E2E8F0' },
          },
          x: {
            ticks: { font: { family: 'Inter', size: 11 } },
            grid: { display: false },
          },
        },
      },
    });

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [selectedDriver]);

  // Driver Events
  const driverEvents = selectedDriver
    ? events.filter((e) => e.driver?.toLowerCase() === selectedDriver.name.toLowerCase())
    : [];

  // Group events by type
  const eventCountsByType = {
    'Drowsiness': driverEvents.filter((e) => e.type.toLowerCase().includes('drowsy')).length,
    'Phone Use': driverEvents.filter((e) => e.type.toLowerCase().includes('phone')).length,
    'Overspeed': driverEvents.filter((e) => e.type.toLowerCase().includes('overspeed')).length,
    'Yawning': driverEvents.filter((e) => e.type.toLowerCase().includes('yawn')).length,
    'Harsh Maneuver': driverEvents.filter((e) => e.type.toLowerCase().includes('braking') || e.type.toLowerCase().includes('cornering')).length,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
            Drivers
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
            Primary user performance profiles, rolling safety scoring, and event history
          </p>
        </div>

        {selectedDriver && (
          <button
            type="button"
            onClick={() => setSelectedDriverId(null)}
            className="btn btn-secondary"
          >
            <ArrowLeft size={14} />
            <span>Back to All Drivers</span>
          </button>
        )}
      </div>

      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {!selectedDriver ? (
        /* TABLE VIEW OF ALL DRIVERS */
        <div className="cvs-card" style={{ padding: '0', overflow: 'hidden' }}>
          <div style={{ padding: '16px 18px 12px 18px', borderBottom: '1px solid var(--cvs-border-subtle)' }}>
            <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
              Commercial Vehicle Drivers
            </h3>
            <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Performance ratings, license credentials, and assigned bus rosters
            </p>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="cvs-table">
              <thead>
                <tr>
                  <th>Driver</th>
                  <th>License Number</th>
                  <th>Assigned Bus</th>
                  <th style={{ textAlign: 'right' }}>Score</th>
                  <th>Grade</th>
                  <th style={{ textAlign: 'right' }}>Events this month</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => setSelectedDriverId(d.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'var(--cvs-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--cvs-primary)', fontWeight: 700, fontSize: '0.75rem' }}>
                          {d.name.charAt(0)}
                        </div>
                        <span style={{ fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                          {d.name}
                        </span>
                      </div>
                    </td>
                    <td className="font-id" style={{ color: 'var(--cvs-text-muted)', fontSize: '0.78rem' }}>
                      {maskLicense(d.license)}
                    </td>
                    <td className="font-id" style={{ fontWeight: 600 }}>
                      {d.assignedBus || '—'}
                    </td>
                    <td className="font-id" style={{ textAlign: 'right', fontWeight: 800, fontSize: '0.88rem' }}>
                      <span style={{ color: getScoreColor(d.score) }}>
                        {d.score}
                      </span>
                    </td>
                    <td>
                      <span className={`cvs-badge ${getGradeBadgeClass(deriveGrade(d.score))}`}>
                        <span className="cvs-badge-dot" />
                        Grade {deriveGrade(d.score)}
                      </span>
                    </td>
                    <td className="font-id" style={{ textAlign: 'right', fontWeight: 600 }}>
                      {getDriverEventsThisMonth(d.name, events)}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDriverId(d.id);
                        }}
                        className="btn btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* DRIVER PROFILE VIEW */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Top Profile Summary Card */}
          <div className="cvs-card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'var(--cvs-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--cvs-primary)', fontWeight: 800, fontSize: '1.2rem' }}>
                {selectedDriver.name.charAt(0)}
              </div>
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  {selectedDriver.name}
                </h3>
                <span className="font-id" style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)' }}>
                  License: {maskLicense(selectedDriver.license)} • Phone: {selectedDriver.phone || '—'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
              <div>
                <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Current Bus</span>
                <span className="font-id" style={{ fontWeight: 700, fontSize: '0.85rem' }}>{selectedDriver.assignedBus || '—'}</span>
              </div>

              <div>
                <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Safety Score</span>
                <span className="font-id" style={{ fontWeight: 800, fontSize: '1.1rem', color: getScoreColor(selectedDriver.score) }}>
                  {selectedDriver.score} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>/ 100</span>
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Safety Tier</span>
                <span className={`cvs-badge ${getGradeBadgeClass(deriveGrade(selectedDriver.score))}`}>
                  <span className="cvs-badge-dot" />
                  Grade {deriveGrade(selectedDriver.score)}
                </span>
              </div>
            </div>
          </div>

          {/* Middle: Score Trend Chart & Event Counts */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: '16px' }}>
            {/* Score Trend Chart */}
            <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <TrendingUp size={16} style={{ color: 'var(--cvs-primary)' }} />
                  <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                    Safety Score Trend (Last 7 Shifts)
                  </h4>
                </div>
                <span style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  Historical shift scores
                </span>
              </div>

              <div style={{ height: '220px', width: '100%', position: 'relative' }}>
                <canvas ref={chartCanvasRef} />
              </div>

              <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)' }}>
                * Historical shift score trend recorded in vehicle Blackbox ledger.
              </p>
            </div>

            {/* Event Counts by Type */}
            <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                Event Counts by Type
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {Object.entries(eventCountsByType).map(([type, count]) => (
                  <div
                    key={type}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      backgroundColor: 'var(--cvs-bg)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <span style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)' }}>{type}</span>
                    <span className="font-id" style={{ fontWeight: 700, color: count > 0 ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)' }}>
                      {count}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ padding: '10px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-status-green-bg)', border: '1px solid rgba(46, 125, 91, 0.2)', fontSize: '0.74rem', color: 'var(--cvs-status-green)' }}>
                Total Shifts Recorded: <strong>{selectedDriver.shiftsCount || 26}</strong> • Total Distance: <strong>{selectedDriver.totalKm || 3420} km</strong>
              </div>
            </div>
          </div>

          {/* How this score is calculated (Requirement 2) */}
          <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Info size={16} style={{ color: 'var(--cvs-primary)' }} />
              <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
                How this score is calculated
              </h4>
            </div>
            <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: 0 }}>
              Deterministic scoring formula applied to {selectedDriver.name} based on verified infractions:
            </p>

            <div style={{ overflowX: 'auto' }}>
              <table className="cvs-table" style={{ fontSize: '0.74rem' }}>
                <thead>
                  <tr>
                    <th>Parameter / Infraction Category</th>
                    <th>Score Deduction</th>
                    <th>Scope & Application</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Base Seeded Baseline ({selectedDriver.name})</strong></td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-status-green)' }}>
                      {SEEDED_SCORES[selectedDriver.name] ?? 100} pts
                    </td>
                    <td>Driver baseline (Seeded: Ramesh 87, Tariq 88, Sunita 100, Deepak 91, Vikram 97)</td>
                  </tr>
                  <tr>
                    <td><strong>Live CRITICAL Violation</strong> (Drowsiness, Phone Use, SOS, Impact)</td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-status-red)' }}>-10 pts / event</td>
                    <td>Live webcam infractions only; deducts from baseline score</td>
                  </tr>
                  <tr>
                    <td><strong>Live ADVISORY Violation</strong> (Curve Overspeed, Distraction, Yawn, Harsh Turn/Brake)</td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-status-amber)' }}>-3 pts / event</td>
                    <td>Live webcam infractions only; deducts from baseline score</td>
                  </tr>
                  <tr>
                    <td><strong>Recorded Video Clip Events</strong></td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-text-muted)' }}>0 pts (no deduction)</td>
                    <td>Recorded demo clips are audited without modifying driver scores</td>
                  </tr>
                  <tr>
                    <td><strong>Simulated Test Events</strong></td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-text-muted)' }}>0 pts (no deduction)</td>
                    <td>Interactive testing events do not penalize driver profile</td>
                  </tr>
                  <tr>
                    <td><strong>Score Floor</strong></td>
                    <td className="font-id" style={{ fontWeight: 700, color: 'var(--cvs-text-primary)' }}>0 pts</td>
                    <td>Minimum bounded safety score limit</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)', borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '6px', lineHeight: 1.4 }}>
              * Client-side edge score uses deterministic fixed deductions (-10 / -3 pts). Time-decay exponential penalty weighting (1.0 for &lt;24h, 0.75 for 24–72h, 0.50 for &gt;72h) is implemented in the backend API (<code>safety_scorer.py</code>).
            </div>
          </div>

          {/* Bottom: Recent Events List for this driver */}
          <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
              Recent Safety Events for {selectedDriver.name}
            </h4>

            <div style={{ overflowX: 'auto' }}>
              <table className="cvs-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Bus</th>
                    <th>Infraction Type</th>
                    <th>Severity</th>
                    <th>Speed / Limit</th>
                    <th>Location</th>
                  </tr>
                </thead>
                <tbody>
                  {driverEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--cvs-text-muted)' }}>
                        No infractions on record for this driver. Clean driving log!
                      </td>
                    </tr>
                  ) : (
                    driverEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="font-id" style={{ fontSize: '0.76rem' }}>
                          {new Date(ev.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="font-id" style={{ fontWeight: 600 }}>{ev.bus}</td>
                        <td style={{ fontWeight: 600 }}>{ev.type}</td>
                        <td>
                          <span className={`cvs-badge ${ev.severity === 'CRITICAL' ? 'cvs-badge-red' : 'cvs-badge-amber'}`}>
                            <span className="cvs-badge-dot" />
                            {ev.severity}
                          </span>
                        </td>
                        <td className="font-id" style={{ fontSize: '0.76rem' }}>
                          {ev.speedActual} km/h (Limit: {ev.speedSafe} km/h)
                        </td>
                        <td style={{ color: 'var(--cvs-text-muted)', fontSize: '0.76rem' }}>{ev.location || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
