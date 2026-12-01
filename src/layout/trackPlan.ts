import type { SiteLayout } from './parse'
import { tk } from './parse'

/**
 * The track movement plan (TSO / CRCC railway equipment) for the dashboard: four phases, one band each, drawn in SAR style.
 * Phase 0 initial situation, 1 transfer to Main Line 1 / 3, 2 tamping of every culvert, 3 parking. Pure (an SVG string).
 */
export const TRACK_W = 1200, TRACK_BAND = 104, TRACK_LEGEND = 28
export const TRACK_H = TRACK_BAND * 4 + TRACK_LEGEND

const TEAL = '#00778B', INK = '#3D3935', ORANGE = '#C8741A', GREY = '#8A9AA0'
const PHASES: { title: string; lines: string[] }[] = [
  { title: 'PHASE 0', lines: ['Initial situation', '(as per TMN)'] },
  { title: 'PHASE 1', lines: ['TSO equipment → Main Line 1', 'CRCC equipment → Main Line 3'] },
  { title: 'PHASE 2', lines: ['Tamping of every culvert:', 'TSO on Main Line 1', 'CRCC on Main Line 3'] },
  { title: 'PHASE 3', lines: ['Parking of TSO and', 'CRCC railway equipment'] },
]
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const num = (c: string) => { const m = c.match(/(\d+)\s*\+\s*(\d+)/); return m ? Number(m[1]) * 1000 + Number(m[2]) : 0 }

export function trackPlanSvg(layouts: SiteLayout[]) {
  const cul = [...layouts].sort((a, b) => num(a.chainage) - num(b.chainage))
  const n = Math.max(1, cul.length)
  const X0 = 255, X1 = 1185
  const cx0 = 690, cx1 = 1130
  const cx = (i: number) => (n === 1 ? (cx0 + cx1) / 2 : cx0 + ((cx1 - cx0) * i) / (n - 1))
  const L1 = 46, L3 = 62 // Main Line 1 / Main Line 3
  const t = (x: number, y: number, s: string, size: number, fill = INK, weight = 400, anchor = 'start') =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`
  const eq = (x: number, y: number, name: 'TSO' | 'CRCC', w = 34) =>
    `<rect x="${x - w / 2}" y="${y - 6}" width="${w}" height="12" rx="2" fill="${name === 'TSO' ? TEAL : ORANGE}"/>${t(x, y + 3, name, 8, '#fff', 700, 'middle')}`
  const arrow = (x: number, y: number, dir: 1 | -1, color = ORANGE) =>
    `<polygon points="${x + 6 * dir},${y} ${x - 4 * dir},${y - 4} ${x - 4 * dir},${y + 4}" fill="${color}"/>`
  const bands: string[] = []
  PHASES.forEach((ph, k) => {
    const y0 = k * TRACK_BAND
    const g: string[] = []
    g.push(`<rect x="0" y="0" width="${TRACK_W}" height="${TRACK_BAND}" fill="${k % 2 ? '#F2F8F9' : '#FFFFFF'}"/>`)
    g.push(`<rect x="0" y="0" width="235" height="${TRACK_BAND}" fill="${k % 2 ? INK : TEAL}"/>`)
    g.push(t(16, 34, ph.title, 20, '#fff', 700))
    ph.lines.forEach((s, i) => g.push(t(16, 54 + i * 15, s, 11.5, '#fff', i === 0 && ph.lines.length > 2 ? 700 : 400)))
    g.push(t(X0, 17, '‹‹‹  HOFUF', 12, INK, 700))
    g.push(t(X1, 17, 'RIYADH  ›››', 12, INK, 700, 'end'))
    // the two main lines
    for (const y of [L1, L3]) g.push(`<line x1="${X0 - 15}" x2="${X1 + 10}" y1="${y}" y2="${y}" stroke="${INK}" stroke-width="1.6"/>`)
    g.push(t(X1 + 8, L1 - 4, 'ML1', 8, GREY, 700, 'end'), t(X1 + 8, L3 + 11, 'ML3', 8, GREY, 700, 'end'))
    // stations 33 and 35 (with the main loop line 35)
    g.push(`<rect x="280" y="30" width="70" height="46" fill="none" stroke="${TEAL}" stroke-width="1.4"/>`, t(315, 26, 'STATION 33', 9.5, TEAL, 700, 'middle'))
    g.push(`<rect x="400" y="30" width="250" height="60" fill="none" stroke="${TEAL}" stroke-width="1.4"/>`, t(525, 26, 'STATION 35', 9.5, TEAL, 700, 'middle'))
    g.push(`<polyline points="430,${L3} 445,80 610,80 625,${L3}" fill="none" stroke="${INK}" stroke-width="1.4"/>`, t(527, 99, 'Main loop line 35', 8.5, GREY, 400, 'middle'))
    // the culverts
    cul.forEach((l, i) => {
      const x = cx(i)
      g.push(`<rect x="${x - 26}" y="30" width="52" height="46" fill="#DDF3E4" stroke="#1E9E4B" stroke-width="2"/>`)
      g.push(t(x, 90, l.code, 10.5, '#117A37', 700, 'middle'), t(x, 101, tk(l.chainage), 8.5, '#117A37', 400, 'middle'))
    })
    // the equipment and its movement
    const loopTSO = 462, loopCRCC = 590
    if (k === 0) {
      g.push(eq(loopTSO, 80, 'TSO', 56), eq(loopCRCC, 80, 'CRCC', 56))
    } else if (k === 1) {
      g.push(eq(loopTSO, 80, 'TSO', 56), eq(loopCRCC, 80, 'CRCC', 56))
      g.push(eq(664, L1, 'TSO'), eq(664, L3, 'CRCC'), arrow(640, L1, 1), arrow(640, L3, 1))
      g.push(`<path d="M${loopTSO + 28},80 L${loopCRCC - 28},80" stroke="${ORANGE}" stroke-width="0"/>`)
    } else if (k === 2) {
      cul.forEach((_, i) => { g.push(eq(cx(i) - 0, L1, 'TSO', 36), eq(cx(i), L3, 'CRCC', 36)) })
      for (let i = 0; i < cul.length - 1; i++) {
        const m = (cx(i) + cx(i + 1)) / 2
        g.push(arrow(m, L1, 1), arrow(m, L3, 1))
      }
      g.push(eq(664, L1, 'TSO'), eq(664, L3, 'CRCC'), arrow(640, L1, 1), arrow(640, L3, 1))
    } else {
      g.push(eq(cx(n - 1), L1, 'TSO', 36), eq(cx(n - 1), L3, 'CRCC', 36))
      for (let i = n - 1; i > 0; i--) { const m = (cx(i) + cx(i - 1)) / 2; g.push(arrow(m, L1, -1), arrow(m, L3, -1)) }
      g.push(arrow(670, L1, -1), arrow(670, L3, -1), arrow(560, L1, -1), arrow(360, L1, -1), arrow(360, L3, -1))
      g.push(eq(loopTSO, 80, 'TSO', 56), eq(loopCRCC, 80, 'CRCC', 56))
    }
    g.push(`<line x1="0" x2="${TRACK_W}" y1="${TRACK_BAND}" y2="${TRACK_BAND}" stroke="#B9CDD3" stroke-width="1"/>`)
    bands.push(`<g transform="translate(0 ${y0})">${g.join('')}</g>`)
  })
  const ly = TRACK_BAND * 4
  const legend = [
    `<rect x="0" y="${ly}" width="${TRACK_W}" height="${TRACK_LEGEND}" fill="#E6F1F4"/>`,
    `<rect x="16" y="${ly + 9}" width="30" height="11" rx="2" fill="${TEAL}"/>`, t(52, ly + 18, 'TSO railway equipment', 10.5),
    `<rect x="190" y="${ly + 9}" width="30" height="11" rx="2" fill="${ORANGE}"/>`, t(226, ly + 18, 'CRCC railway equipment', 10.5),
    `<rect x="372" y="${ly + 7}" width="16" height="15" fill="#DDF3E4" stroke="#1E9E4B" stroke-width="2"/>`, t(394, ly + 18, 'Culvert (TK = track kilometre)', 10.5),
    arrow(588, ly + 14, 1), t(600, ly + 18, 'Direction of movement', 10.5),
    t(TRACK_W - 12, ly + 18, 'OTMP movement plan – schematic, not to scale', 9.5, GREY, 400, 'end'),
  ]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TRACK_W}" height="${TRACK_H}" viewBox="0 0 ${TRACK_W} ${TRACK_H}" font-family="Calibri, Inter, sans-serif"><rect width="${TRACK_W}" height="${TRACK_H}" fill="#fff"/>${bands.join('')}${legend.join('')}</svg>`
  return { svg, width: TRACK_W, height: TRACK_H }
}
