import { C } from '../report/brand'
import { trackLines, unit, type SiteLayout } from './parse'

/** Schematic of one location (brief §5): fence, north arrow, track, work zone, cells, flow. */
export function LayoutCard({ layout }: { layout: SiteLayout }) {
  const W = 220, H = 190, TITLE = 22, CAP = 24
  const n = layout.cells && layout.cells > 0 ? Math.min(layout.cells, 8) : 0
  const zoneX = 34, zoneW = 152, zoneY = 52, zoneH = 92
  const gap = 4
  const cellW = n ? (zoneW - 12 - gap * (n - 1)) / n : 0
  const title = [layout.code, layout.chainage].filter(Boolean).join('  -  ')
  const pipe = layout.kind === 'pipe'
  const tracks = trackLines(layout.lines)
  const bandH = tracks.length === 1 ? 32 : tracks.length === 2 ? 22 : 16
  const bandGap = tracks.length === 1 ? 0 : tracks.length === 2 ? 4 : 3
  const trackTop = 94 - (tracks.length * bandH + (tracks.length - 1) * bandGap) / 2
  const left = layout.cells != null ? `${layout.cells} ${unit(layout.kind, layout.cells)}`.toUpperCase() : `${pipe ? 'PIPES' : 'CELLS'}: -`
  const lenText = layout.length ? `  ·  L ${layout.length}`.toUpperCase() : ''
  const right = [layout.otmp, layout.station].filter(Boolean).join(' – ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', background: C.tint1 }} role="img"
      aria-label={`Layout ${layout.code}`} fontFamily="Calibri, Inter, sans-serif">
      <rect width={W} height={H} fill={C.tint1} stroke={C.grey} />
      <rect width={W} height={TITLE} fill={C.blue} />
      <text x={8} y={15} fill="#fff" fontSize={11} fontWeight={700}>{title}</text>
      {layout.lines && <text x={W - 8} y={15} fill="#fff" fontSize={9} fontWeight={700} textAnchor="end">{tracks.length} {tracks.length === 1 ? 'LINE' : 'LINES'}</text>}

      {/* fence lines */}
      <line x1={6} x2={W - 6} y1={TITLE + 8} y2={TITLE + 8} stroke={C.slate} strokeWidth={1} strokeDasharray="5 3" />
      <line x1={6} x2={W - 6} y1={H - CAP - 8} y2={H - CAP - 8} stroke={C.slate} strokeWidth={1} strokeDasharray="5 3" />

      {/* north arrow */}
      <g transform={`translate(${W - 18}, ${TITLE + 30})`}>
        <polygon points="0,-12 5,4 0,1 -5,4" fill={C.black} />
        <text y={14} textAnchor="middle" fontSize={8} fontWeight={700} fill={C.black}>N</text>
      </g>

      {/* ballasted track bands (one per railway line over the culvert), each with two rails and its line label */}
      {tracks.map((name, k) => {
        const y0 = trackTop + k * (bandH + bandGap)
        return (
          <g key={k}>
            <rect x={0} y={y0} width={W} height={bandH} fill={C.grey} />
            <line x1={0} x2={W} y1={y0 + bandH * 0.25} y2={y0 + bandH * 0.25} stroke={C.black} strokeWidth={bandH > 20 ? 2 : 1.5} />
            <line x1={0} x2={W} y1={y0 + bandH * 0.75} y2={y0 + bandH * 0.75} stroke={C.black} strokeWidth={bandH > 20 ? 2 : 1.5} />
            {Array.from({ length: 22 }, (_, i) => (
              <line key={i} x1={5 + i * 10} x2={5 + i * 10} y1={y0 + bandH * 0.2} y2={y0 + bandH * 0.8} stroke={C.slate} strokeWidth={1} />
            ))}
            {name && <text x={3} y={y0 + bandH / 2 + 2.5} fontSize={6.5} fontWeight={700} fill={C.black} stroke={C.grey} strokeWidth={2} paintOrder="stroke">{name}</text>}
          </g>
        )
      })}

      {/* red dashed work / excavation zone */}
      <rect x={zoneX} y={zoneY} width={zoneW} height={zoneH} fill="none" stroke={C.red} strokeWidth={1.5} strokeDasharray="6 3" />

      {/* one teal box per cell, or one pipe (circle in plan, headwall-to-headwall) */}
      {Array.from({ length: n }, (_, i) => (
        <g key={i}>
          {pipe ? (
            <>
              <rect x={zoneX + 6 + i * (cellW + gap) + cellW * 0.18} y={zoneY + 10} width={cellW * 0.64} height={zoneH - 20} rx={cellW * 0.32} fill={C.blue} fillOpacity={0.88} stroke="#fff" />
              <ellipse cx={zoneX + 6 + i * (cellW + gap) + cellW / 2} cy={zoneY + 10 + (zoneH - 20) * 0.1} rx={cellW * 0.26} ry={(zoneH - 20) * 0.06} fill="#fff" fillOpacity={0.35} />
            </>
          ) : (
            <rect x={zoneX + 6 + i * (cellW + gap)} y={zoneY + 10} width={cellW} height={zoneH - 20} fill={C.blue} fillOpacity={0.88} stroke="#fff" />
          )}
          <text x={zoneX + 6 + i * (cellW + gap) + cellW / 2} y={zoneY + zoneH / 2 + 3} textAnchor="middle" fill="#fff" fontSize={n > 4 ? 6.5 : 8} fontWeight={700}>
            {pipe ? 'PIPE' : 'CELL'} {i + 1}
          </text>
        </g>
      ))}

      {/* flow arrow */}
      <g stroke={C.black} fill={C.black}>
        <line x1={60} x2={152} y1={H - CAP - 22} y2={H - CAP - 22} strokeWidth={1.5} />
        <polygon points={`158,${H - CAP - 22} 150,${H - CAP - 26} 150,${H - CAP - 18}`} />
      </g>
      <text x={106} y={H - CAP - 26} textAnchor="middle" fontSize={7} fontWeight={700} fill={C.black}>FLOW</text>

      {/* caption bar */}
      <rect y={H - CAP} width={W} height={CAP} fill={C.black} />
      <text x={8} y={H - 8} fill="#fff" fontSize={10} fontWeight={700}>{left}{lenText}</text>
      <text x={W - 8} y={H - 8} fill="#fff" fontSize={10} fontWeight={700} textAnchor="end">{right}</text>
    </svg>
  )
}

export function LayoutCards({ layouts }: { layouts: SiteLayout[] }) {
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
      {layouts.map((l, i) => <div key={i} style={{ flex: '1 1 0', minWidth: 0 }}><LayoutCard layout={l} /></div>)}
    </div>
  )
}
