/**
 * Shared model. All datetimes are "floating" wall-clock times held in a UTC Date
 * (Excel has no time zone), so always read them with the getUTC* accessors.
 */
export type Rel = 'FS' | 'SS' | 'FF' | 'SF'
export type HoursOrDays = 'hours' | 'days'

/** Shutdown details of the whole project (SAR protocol NSR-SWP-01-PM-MD). */
export interface ShutdownInfo {
  /** Shutdown Ref (the shutdown's reference). */
  ref?: string
  /** Contractor Responsible Manager (the shutdown manager). */
  manager?: string
  /** When the last status update was logged (floating wall clock). */
  lastUpdate?: Date
  /** Draw the track movement plan (TSO / CRCC equipment, four phases) above the dashboard table of the SAR tracker workbook. */
  trackPlan?: boolean
  /** The SAR document control block (header / footer of the report pages and the forms); blanks use the protocol's own values. */
  doc?: { fn?: string; dept?: string; title?: string; docNo?: string; rev?: string; effective?: string }
}

/** What the contractor writes on the protocol forms (Appendix B, C, D); the rest of each form is filled from the tracker. */
export interface ProtocolData {
  /** Delay Notification, by "location:activity". */
  notices?: Record<string, { impact?: string; recovery?: string; resources?: string; sarSupport?: string }>
  /** Recovery Plan, by location index. */
  plans?: Record<string, { criticalPath?: string; measures?: string; resources?: string; sarSupport?: string }>
  /** Shutdown Status Update (the whole project). */
  status?: { recovery?: string; sarSupport?: string; operational?: string }
}

export interface Settings {
  shutdown?: ShutdownInfo
  projectName: string
  reportTitle: string
  subtitle: string
  preparedBy: string
  /** Data date. Falls back to possessionStart when M5 has no usable value. */
  cutoff: Date
  cutoffDefaulted: boolean
  /** true: the data date is "now" (Excel's NOW()), refreshed while the app is open; false/absent: the stored `cutoff` date. */
  cutoffNow?: boolean
  /** Widths (px) of the report table's columns, when the user has dragged them. */
  tableCols?: number[]
  /** Widths (px) of the Activities tab's columns, when the user has dragged them. */
  activityCols?: number[]
  /** Widths (px) of the first 8 columns of the cover's summary table (the progress column takes the rest). */
  /** true: the Planned / Forecast columns of the report show start and finish (stacked in one cell), not only the finish. */
  dateRange?: boolean
  /** true: the report table shows the Predecessors / Successors columns (hidden by default). */
  relCols?: boolean
  summaryCols?: number[]
  /** Heights (px) of the summary table's rows (header, each location, total); null = automatic. */
  summaryRows?: (number | null)[]
  possessionStart: Date
  duration: number
  unit: HoursOrDays
  /** Derived: possessionStart + duration. */
  possessionEnd: Date
  ganttStart: Date
  ganttSpan: number
  ganttSpanUnit: HoursOrDays
}

/** Input columns of one activity row (§3.3). Calculated columns are not imported. */
/** A further relationship of an activity (the first one is `pred` / `rel` / `lagH`): the activity starts when the LAST of them allows it. */
export interface ExtraLink { pred: number; rel: Rel; lagH: number }

export interface ActivityInput {
  /** 1-based position inside the location block; predecessors refer to this. */
  no: number
  /** Source worksheet row, for error messages. */
  sourceRow: number
  name: string
  durationH: number | null
  pred: number
  rel: Rel
  lagH: number
  /** More predecessors besides the first (when an activity is linked to several). */
  more?: ExtraLink[]
  actualStartDate: Date | null
  /** Hours since midnight, or null when blank. */
  actualStartTime: number | null
  actualFinishDate: Date | null
  actualFinishTime: number | null
  /** 0–1, or null when blank. */
  pct: number | null
  remarks: string
  /** Height (px) of this activity's row on the report page, when dragged; absent = automatic. */
  /** Shutdown details (SAR protocol): crew / team, equipment, manpower, hold point (inspection), whether SAR attends it. */
  crew?: string
  equipment?: string
  manpower?: number | null
  holdPoint?: string
  sarAttend?: boolean
  /** Why it is late (a Delay Cause from the list), for the delay notification. */
  delayCause?: string
  rowH?: number
  /** Height (px) of this activity's row in the Activities tab, when dragged. */
  edH?: number
}

export interface LocationInput {
  name: string
  scope: string
  activities: ActivityInput[]
}

export interface Project {
  settings: Settings
  locationCount: number
  activityRowsPerLocation: number
  locations: LocationInput[]
  protocol?: ProtocolData
  /** Non-fatal things worth showing the user (§10). */
  warnings: string[]
  /** Which kind of workbook this came from; a CRP2 sheet has no predecessor links, so Claude reviews them. */
  source?: 'tracker' | 'crp2'
}
