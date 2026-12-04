import { describe, expect, it } from 'vitest'
import { computeProject } from '../src/engine/schedule'
import { lastPlanFinishH, levelOf, nextUpdate, worst } from '../src/protocol/status'
import { at, project } from './helpers'

describe('protocol status levels', () => {
  it('two codes only: green when early or on time, red when the location finishes later than planned or the handback is at risk', () => {
    const g = computeProject(project([{ durationH: 10 }], { cutoff: at(0) })).locations[0]
    expect(levelOf(g)).toBe('Green')
    const tight = computeProject(project([{ durationH: 47 }], { cutoff: at(0) })).locations[0] // 1 h of buffer, on plan: still green
    expect(levelOf(tight)).toBe('Green')
    const late = computeProject(project([{ durationH: 10 }, { durationH: 10, pred: 1 }], { cutoff: at(15) })).locations[0] // nothing started: late, forecast moves
    expect(levelOf(late)).toBe('Red')
    const r = computeProject(project([{ durationH: 40 }], { cutoff: at(20) })).locations[0] // forecast 60 h in a 48 h window
    expect(levelOf(r)).toBe('Red')
  })
  it('before the possession starts a plan that fits the window is green, however tight', () => {
    const tight = computeProject(project([{ durationH: 47 }], { cutoff: at(0) })).locations[0]
    expect(levelOf(tight, true)).toBe('Green')
    const over = computeProject(project([{ durationH: 50 }], { cutoff: at(0) })).locations[0] // the plan itself overruns the window
    expect(levelOf(over, true)).toBe('Red')
  })
  it('red only when later than the LAST planned finish of all locations', () => {
    const loc = { bufferToHandback: 8, plannedFinishH: 19, forecastFinishH: 19.6 }
    expect(levelOf(loc)).toBe('Red') // alone: 36 min after its own plan
    expect(levelOf(loc, false, 48)).toBe('Green') // the last planned finish of all locations is hour 48: still early
    expect(levelOf({ ...loc, forecastFinishH: 48.5 }, false, 48)).toBe('Red')
    expect(lastPlanFinishH([{ plannedFinishH: 19 }, { plannedFinishH: 48 }, { plannedFinishH: 23 }])).toBe(48)
  })
  it('worst of several and the next update interval', () => {
    expect(worst(['Green', 'Orange', 'Yellow'])).toBe('Orange')
    const last = new Date(Date.UTC(2026, 11, 4, 10, 0))
    expect(nextUpdate(last, 'Green')!.getUTCHours()).toBe(12)
    expect(nextUpdate(last, 'Yellow')!.getUTCHours()).toBe(11)
    expect(nextUpdate(last, 'Red')!.getUTCMinutes()).toBe(30)
    expect(nextUpdate(undefined, 'Red')).toBeNull()
  })
})
