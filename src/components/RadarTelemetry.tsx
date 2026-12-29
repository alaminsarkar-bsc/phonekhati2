import { TestId, TestResult, TestStatus } from '../types';
import { TEST_META } from '../utils/diagnostics';

interface RadarTelemetryProps {
  results: Record<TestId, TestResult>;
  scanning: boolean;
  overallScore: number;
  testedCount: number;
}

export function RadarTelemetry({
  results,
  scanning,
  overallScore,
  testedCount,
}: RadarTelemetryProps) {
  const cx = 150;
  const cy = 150;
  const maxR = 96;
  const count = TEST_META.length;

  const pointAt = (index: number, radiusRatio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * radiusRatio,
      y: cy + Math.sin(angle) * maxR * radiusRatio,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1.0];

  const dataPoints = TEST_META.map((meta, idx) => {
    const r = results[meta.id];
    const ratio = r && r.status !== TestStatus.PENDING ? Math.max(0.14, r.score / 100) : 0.08;
    return pointAt(idx, ratio);
  });

  const polygonPath = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg
        viewBox="0 0 300 300"
        className="w-full max-w-[300px] h-auto select-none"
        role="img"
        aria-label="হার্ডওয়্যার ডায়াগনস্টিক রাডার চার্ট"
      >
        <defs>
          <radialGradient id="pkRadarCone" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(34,211,238,0.28)" />
            <stop offset="100%" stopColor="rgba(34,211,238,0.02)" />
          </radialGradient>
        </defs>

        {/* Concentric calibration polygons */}
        {rings.map((ring) => {
          const pts = TEST_META.map((_, i) => {
            const p = pointAt(i, ring);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeWidth="1"
            />
          );
        })}

        {/* Outer calibration circle ticks */}
        <circle
          cx={cx}
          cy={cy}
          r={maxR + 10}
          fill="none"
          stroke="rgba(34,211,238,0.14)"
          strokeWidth="1"
          strokeDasharray="2 6"
        />

        {/* Radial axes */}
        {TEST_META.map((meta, i) => {
          const outer = pointAt(i, 1);
          const labelPt = pointAt(i, 1.24);
          const res = results[meta.id];
          const isPass = res?.status === TestStatus.PASS;
          const isFail = res?.status === TestStatus.FAIL;
          return (
            <g key={meta.id}>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="rgba(148,163,184,0.18)"
                strokeWidth="1"
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="central"
                className="text-[11px] font-medium"
                fill={isPass ? '#34d399' : isFail ? '#fb7185' : '#cbd5e1'}
              >
                {meta.shortTitle}
              </text>
            </g>
          );
        })}

        {/* Subtle robotic rotating sweep cone */}
        <g className={scanning ? 'animate-radar-sweep' : 'animate-radar-sweep opacity-50'}>
          <path
            d={`M ${cx} ${cy} L ${cx} ${cy - maxR} A ${maxR} ${maxR} 0 0 1 ${cx + 56} ${cy - 78} Z`}
            fill="url(#pkRadarCone)"
          />
          <line
            x1={cx}
            y1={cy}
            x2={cx}
            y2={cy - maxR}
            stroke="rgba(34,211,238,0.55)"
            strokeWidth="1.2"
          />
        </g>

        {/* Result polygon */}
        <polygon
          points={polygonPath}
          fill={testedCount > 0 ? 'rgba(6,182,212,0.2)' : 'rgba(148,163,184,0.06)'}
          stroke={testedCount > 0 ? '#22d3ee' : 'rgba(148,163,184,0.35)'}
          strokeWidth="1.8"
        />

        {/* Vertex points */}
        {dataPoints.map((p, i) => {
          const st = results[TEST_META[i].id]?.status;
          const color =
            st === TestStatus.PASS
              ? '#10b981'
              : st === TestStatus.WARN || st === TestStatus.MANUAL
              ? '#f59e0b'
              : st === TestStatus.FAIL
              ? '#f43f5e'
              : '#64748b';
          return (
            <circle
              key={TEST_META[i].id}
              cx={p.x}
              cy={p.y}
              r={st === TestStatus.PENDING ? 2.5 : 4}
              fill={color}
              stroke="#060A10"
              strokeWidth="1.2"
            />
          );
        })}

        {/* Center readout */}
        <circle cx={cx} cy={cy} r="32" fill="#060A10" stroke="rgba(34,211,238,0.28)" strokeWidth="1" />
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="font-mono text-[20px] font-semibold"
          fill="#f8fafc"
        >
          {testedCount > 0 ? `${overallScore}` : '--'}
        </text>
        <text
          x={cx}
          y={cy + 14}
          textAnchor="middle"
          className="font-mono text-[9px] tracking-wider"
          fill="#94a3b8"
        >
          {testedCount}/{TEST_META.length} DONE
        </text>
      </svg>
    </div>
  );
}
