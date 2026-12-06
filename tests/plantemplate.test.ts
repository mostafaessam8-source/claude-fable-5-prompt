import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeProject } from '../src/engine/schedule'
import { parseWorkbook } from '../src/import/parse'
import { buildPlanTemplate, isPlanTemplate, parsePlanTemplate } from '../src/import/planTemplate'
import { parseLayout } from '../src/layout/parse'
import { addLink } from '../src/links/edit'
import { patchActivity } from '../src/links/edit'

const FIXTURE = readFileSync('tests/fixtures/EWR_Phase2_Shutdown03_Progress_Tracker.xlsx')

describe('SAR plan template', () => {
  it('the blank template is recognised and its example reads back', async () => {
    const x = await buildPlanTemplate()
    expect(await isPlanTemplate(x)).toBe(true)
    const { project, layouts } = await parsePlanTemplate(x)
    expect(layouts.map((l) => l.code)).toEqual(['C290', 'C291'])
    const r = computeProject(project).locations[0].activities
    expect(r.map((a) => [a.plannedStartH, a.plannedFinishH])).toEqual([[1, 2], [2, 4]])
    expect(project.locations[0].activities[1].pred).toBe(1)
    expect(project.locations[0].activities[1].holdPoint).toMatch(/HP-1/)
    expect(project.locations[0].activities[1].sarAttend).toBe(true)
  }, 60000)
  it('a project survives the trip through the template: dates, several links, shutdown details, actuals', async () => {
    const base = await parseWorkbook(FIXTURE)
    let p = addLink(base, 0, 5, { pred: 2, rel: 'SS', lagH: 0 }, 3)
    p = patchActivity(p, 0, 3, { crew: 'Track 1', equipment: 'Loader', manpower: 12, holdPoint: 'HP-2 Levels', sarAttend: true, delayCause: 'Weather', actualStartDate: new Date(Date.UTC(2026, 9, 16)), actualStartTime: 3, pct: 0.4, remarks: 'note' })
    p = { ...p, settings: { ...p.settings, shutdown: { ref: 'SD-03', manager: 'A. Manager' } } }
    const layouts = p.locations.map((l) => parseLayout(l.name, l.scope))
    const bytes = await buildPlanTemplate(p, layouts)
    const zip = await (await import('jszip')).default.loadAsync(bytes)
    const gantt = await zip.file('xl/worksheets/sheet5.xml')!.async('string')
    expect((gantt.match(/<brk /g) ?? []).length).toBe(p.locations.length - 1) // one culvert per printed page
    const back = await parsePlanTemplate(bytes)
    const a = computeProject(p), b = computeProject(back.project)
    expect(b.locations.length).toBe(a.locations.length)
    for (let i = 0; i < a.locations.length; i++) {
      expect(b.locations[i].activities.map((x) => [x.plannedStartH, x.plannedFinishH])).toEqual(a.locations[i].activities.map((x) => [x.plannedStartH, x.plannedFinishH]))
      expect(b.locations[i].activities.map((x) => x.name)).toEqual(a.locations[i].activities.map((x) => x.name))
    }
    const t = back.project.locations[0].activities[2]
    expect([t.crew, t.equipment, t.manpower, t.holdPoint, t.sarAttend, t.delayCause, t.pct, t.remarks]).toEqual(['Track 1', 'Loader', 12, 'HP-2 Levels', true, 'Weather', 0.4, 'note'])
    expect(t.actualStartTime).toBe(3)
    expect(back.project.locations[0].activities[4].more?.length).toBe(1) // the second relationship came back
    expect(back.project.settings.shutdown).toMatchObject({ ref: 'SD-03', manager: 'A. Manager' })
    expect(back.project.settings.possessionStart.getTime()).toBe(p.settings.possessionStart.getTime())
  }, 120000)
  it('the tracker workbook has the live sheets in order, with formulas', async () => {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await buildPlanTemplate()) as unknown as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Dashboard', 'Gantt', 'Status Update', 'Shutdown Delay', 'Project', 'Locations', 'Plan', 'Lists'])
    const f = (ws: string, a: string) => (wb.getWorksheet(ws)!.getCell(a).value as { formula?: string }).formula
    expect(f('Gantt', 'C4')).toMatch(/NOW\(\)/)
    expect(f('Gantt', 'G9')).toMatch(/Plan!/) // row 7 is the culvert's header block, its first activity starts under it
    expect(f('Status Update', 'B9')).toMatch(/SUMPRODUCT/)
    expect(wb.getWorksheet('Shutdown Delay')!.getCell('B6').value).toMatch(/Culvert C290/)
    for (const w of wb.worksheets) expect(w.pageSetup.paperSize).toBe(9) // every sheet prints on A4
    expect(wb.getWorksheet('Gantt')!.pageSetup.fitToWidth).toBe(1)
  }, 60000)
  it('updates typed on the Gantt (outside the print area) are read back and win over the Plan sheet', async () => {
    const x = await buildPlanTemplate()
    const wb = new (await import('exceljs')).default.Workbook()
    await wb.xlsx.load(x as unknown as ArrayBuffer)
    const g = wb.getWorksheet('Gantt')!
    // find the update columns by their headers, and the first activity row (its Ref is a formula: give it the result Excel would have cached)
    const cols = new Map<string, number>()
    g.getRow(5).eachCell((c, i) => cols.set(String(c.value), i))
    expect([...cols.keys()]).toEqual(expect.arrayContaining(['ACTUAL START', 'ACTUAL FINISH', '% COMPLETE', 'DELAY CAUSE', 'REMARKS']))
    const refCell = g.getCell(9, 1)
    refCell.value = { formula: String((refCell.value as { formula: string }).formula), result: 'C290-01' } as never
    g.getCell(4, cols.get('ACTUAL START')! + 0).value = 'UPDATE TIME ▸'
    g.getCell(4, cols.get('ACTUAL START')! + 1).value = new Date(Date.UTC(2026, 11, 4, 6, 0))
    g.getCell(9, cols.get('ACTUAL START')!).value = new Date(Date.UTC(2026, 11, 4, 0, 30))
    g.getCell(9, cols.get('% COMPLETE')!).value = 0.5
    g.getCell(9, cols.get('DELAY CAUSE')!).value = 'Weather'
    g.getCell(9, cols.get('REMARKS')!).value = 'typed on the Gantt'
    const back = new Uint8Array(await wb.xlsx.writeBuffer())
    const { project } = await parsePlanTemplate(back)
    const a = project.locations[0].activities[0]
    expect(a.pct).toBe(0.5)
    expect(project.settings.cutoff).toEqual(new Date(Date.UTC(2026, 11, 4, 6, 0)))
    expect(project.settings.cutoffDefaulted).toBe(false)
    expect(a.delayCause).toBe('Weather')
    expect(a.remarks).toBe('typed on the Gantt')
    expect(a.actualStartDate).toEqual(new Date(Date.UTC(2026, 11, 4)))
    expect(a.actualStartTime).toBeCloseTo(0.5, 6)
  }, 60000)
  it('refuses other workbooks', async () => {
    expect(await isPlanTemplate(FIXTURE)).toBe(false)
    await expect(parsePlanTemplate(FIXTURE)).rejects.toThrow(/not the SAR Shutdown Plan template/)
  }, 60000)
})
