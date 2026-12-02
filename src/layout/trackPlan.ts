import type { SiteLayout } from './parse'
import { tk } from './parse'

/**
 * The site plan of the shutdown for the dashboard: one strip with the landmarks only, in SAR style. Hofuf on the left, Riyadh on the right,
 * Main Line 1 and Main Line 3, Station 33 and Station 35 with their turnouts and the culverts side by side, in chainage order.
 * Pure (an SVG string); schematic, not to scale.
 */
export const TRACK_W = 1200, TRACK_BAND = 196, TRACK_LEGEND = 30
export const TRACK_H = TRACK_BAND + TRACK_LEGEND

const TEAL = '#00778B', INK = '#3D3935', GREY = '#6B7B80', GREEN = '#1E9E4B', GREEN_D = '#117A37', GREEN_L = '#DDF3E4'
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const num = (c: string) => { const m = c.match(/(\d+)\s*\+\s*(\d+)/); return m ? Number(m[1]) * 1000 + Number(m[2]) : 0 }

export function trackPlanSvg(layouts: SiteLayout[]) {
  const cul = [...layouts].sort((a, b) => num(a.chainage) - num(b.chainage))
  const n = Math.max(1, cul.length)
  const L1 = 90, L3 = 114 // Main Line 1 / Main Line 3
  const cx0 = 790, cx1 = 1120
  const cx = (i: number) => (n === 1 ? (cx0 + cx1) / 2 : cx0 + ((cx1 - cx0) * i) / (n - 1))
  const t = (x: number, y: number, s: string, size: number, fill = INK, weight = 400, anchor = 'start', extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`
  const pt = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${TEAL}" stroke="#fff" stroke-width="1.2"/>`
  const g: string[] = []
  g.push(`<rect width="${TRACK_W}" height="${TRACK_BAND}" fill="#FFFFFF"/>`)
  // direction of the line
  g.push(t(24, 26, '‹‹‹  HOFUF', 15, INK, 700), t(TRACK_W - 24, 26, 'RIYADH  ›››', 15, INK, 700, 'end'))
  g.push(`<line x1="24" x2="${TRACK_W - 24}" y1="40" y2="40" stroke="#CFE0E5" stroke-width="1"/>`)
  // the two main lines
  for (const y of [L1, L3]) g.push(`<line x1="20" x2="${TRACK_W - 20}" y1="${y}" y2="${y}" stroke="${INK}" stroke-width="2"/>`)
  g.push(t(30, L1 - 8, 'MAIN LINE 1', 10.5, GREY, 700), t(30, L3 + 17, 'MAIN LINE 3', 10.5, GREY, 700))
  // Station 33: a crossover between the two lines (turnouts 33P02 / 33P04)
  g.push(`<rect x="150" y="62" width="170" height="78" rx="3" fill="none" stroke="${TEAL}" stroke-width="1.6"/>`, t(235, 56, 'STATION 33', 11.5, TEAL, 700, 'middle'))
  g.push(`<line x1="196" y1="${L1}" x2="238" y2="${L3}" stroke="${INK}" stroke-width="2"/>`, pt(196, L1), pt(238, L3))
  g.push(t(190, L1 - 8, '33P02', 9.5, TEAL, 700, 'end'), t(244, L3 + 17, '33P04', 9.5, TEAL, 700, 'start'))
  // Station 35: the main loop line 35 with its turnouts 35P05 / 35P07 (west) and 35P06 / 35P08 (east)
  g.push(`<rect x="380" y="62" width="340" height="112" rx="3" fill="none" stroke="${TEAL}" stroke-width="1.6"/>`, t(550, 56, 'STATION 35', 11.5, TEAL, 700, 'middle'))
  g.push(`<polyline points="440,${L3} 470,152 630,152 660,${L3}" fill="none" stroke="${INK}" stroke-width="2"/>`)
  g.push(pt(440, L3), pt(470, 152), pt(660, L3), pt(630, 152))
  g.push(t(432, L3 + 17, '35P05', 9.5, TEAL, 700, 'end'), t(466, 168, '35P07', 9.5, TEAL, 700, 'end'), t(668, L3 + 17, '35P06', 9.5, TEAL, 700, 'start'), t(634, 168, '35P08', 9.5, TEAL, 700, 'start'))
  g.push(t(550, 146, 'Main loop line 35', 9.5, GREY, 400, 'middle'))
  // the culverts side by side, in chainage order
  cul.forEach((l, i) => {
    const x = cx(i)
    g.push(`<rect x="${x - 30}" y="62" width="60" height="78" rx="3" fill="${GREEN_L}" stroke="${GREEN}" stroke-width="2"/>`)
    g.push(t(x, 160, l.code, 14, GREEN_D, 700, 'middle'), t(x, 175, tk(l.chainage), 10.5, GREEN_D, 700, 'middle'))
    if (l.cells) g.push(t(x, 189, `${l.cells} ${l.kind === 'pipe' ? 'pipe' : 'cell'}${l.cells === 1 ? '' : 's'}`.toUpperCase(), 8.5, GREY, 700, 'middle', 'letter-spacing="0.6"'))
  })
  g.push(`<line x1="0" x2="${TRACK_W}" y1="${TRACK_BAND}" y2="${TRACK_BAND}" stroke="#B9CDD3" stroke-width="1"/>`)
  const ly = TRACK_BAND
  const legend = [
    `<rect x="0" y="${ly}" width="${TRACK_W}" height="${TRACK_LEGEND}" fill="#E6F1F4"/>`,
    `<rect x="16" y="${ly + 8}" width="18" height="15" fill="${GREEN_L}" stroke="${GREEN}" stroke-width="2"/>`, t(40, ly + 20, 'Culvert (TK = track kilometre)', 11),
    `<rect x="250" y="${ly + 8}" width="22" height="15" rx="2" fill="none" stroke="${TEAL}" stroke-width="1.6"/>`, t(278, ly + 20, 'Station', 11),
    pt(356, ly + 15), t(368, ly + 20, 'Turnout', 11),
    `<line x1="440" x2="470" y1="${ly + 15}" y2="${ly + 15}" stroke="${INK}" stroke-width="2"/>`, t(478, ly + 20, 'Main Line 1 / Main Line 3', 11),
    t(TRACK_W - 14, ly + 20, 'Site plan – schematic, not to scale', 10, GREY, 400, 'end'),
  ]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TRACK_W}" height="${TRACK_H}" viewBox="0 0 ${TRACK_W} ${TRACK_H}" font-family="Calibri, Inter, sans-serif"><rect width="${TRACK_W}" height="${TRACK_H}" fill="#fff"/>${g.join('')}${legend.join('')}</svg>`
  return { svg, width: TRACK_W, height: TRACK_H }
}
