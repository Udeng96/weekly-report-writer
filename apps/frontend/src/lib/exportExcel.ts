import JSZip from 'jszip'
import { TEMPLATE_B64 } from './excelTemplate'
import { treeToText } from './treeUtils'
import type { Entry, Project, AuthorInfo } from '@weekly/shared'

interface WeekDate {
  label: string
  day: string
  date: Date
}

interface ExportParams {
  entries: Entry[]
  nextEntries: Entry[]
  weekDates: WeekDate[]
  nextWeekDates: WeekDate[]
  dayStatuses: Record<string, string>
  nextDayStatuses: Record<string, string>
  summary: { thisWeek?: string; nextWeek?: string } | null | undefined
  projects: Project[]
  user: AuthorInfo
}

const STATUS_LABELS: Record<string, string> = {
  annual: '연차',
  holiday: '공휴일',
  dayoff: '쉬는날',
  am_half: '오전반차',
  pm_half: '오후반차',
}

const xe = (s: string) =>
  (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function getSlotContent(
  ents: Entry[],
  dateLabel: string,
  time: string,
  dStatuses: Record<string, string>,
  projects: Project[],
): [string, string, string] {
  const sk = dStatuses[dateLabel]
  if (sk && ['annual', 'holiday', 'dayoff'].includes(sk))
    return [STATUS_LABELS[sk], '', '']
  if (sk === 'am_half' && time === '오전') return ['오전반차', '', '']
  if (sk === 'pm_half' && time === '오후') return ['오후반차', '', '']

  const found = ents.filter((e) => e.dateLabel === dateLabel && e.timeSlot === time)
  const content = found
    .map((e) => {
      const proj = e.projectId ? projects.find((p) => p.id === e.projectId) : null
      const prefix = proj
        ? `□ ${proj.name}\n`
        : e.customProjectName
          ? `□ ${e.customProjectName}\n`
          : ''
      return prefix + treeToText((e.tree as any) || [])
    })
    .join('\n\n')
  const special = found
    .map((e) =>
      e.isOffsite ? (e.offsitePlace ? `외근(${e.offsitePlace})` : '외근') : '',
    )
    .filter(Boolean)
    .join(', ')
  const note = found
    .map((e) => e.note)
    .filter(Boolean)
    .join(', ')
  return [content, special, note]
}

const CELL_TO_IDX: Record<string, number> = {
  D12: 46, E12: 47, F12: 48,
  D14: 49, E14: 50, F14: 51,
  D16: 52, E16: 53, F16: 54,
  D18: 55, E18: 56, F18: 57,
  D20: 58, E20: 59, F20: 60,
  D22: 61, E22: 62, F22: 63,
  D24: 64, E24: 65, F24: 66,
  D26: 67, E26: 68, F26: 69,
  D28: 70, E28: 71, F28: 72,
  D30: 73, E30: 74, F30: 75,
  D39: 76, E39: 77, F39: 78,
  D41: 79, E41: 80, F41: 81,
  D43: 82, E43: 83, F43: 84,
  D45: 85, E45: 86, F45: 87,
  D47: 88, E47: 89, F47: 90,
  D49: 91, E49: 92, F49: 93,
  D51: 94, E51: 95, F51: 96,
  D53: 97, E53: 98, F53: 99,
  D55: 100, E55: 101, F55: 102,
  D57: 103, E57: 104, F57: 105,
}

export async function exportToExcel({
  entries,
  nextEntries,
  weekDates,
  nextWeekDates,
  dayStatuses,
  nextDayStatuses,
  summary,
  projects,
  user,
}: ExportParams) {
  const today = new Date()
  const ds = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`

  const TIMES = ['오전', '오후'] as const

  const thisSlots: [string, string, string][] = []
  weekDates.forEach((wd) =>
    TIMES.forEach((t) =>
      thisSlots.push(getSlotContent(entries, wd.label, t, dayStatuses, projects)),
    ),
  )

  const nextSlots: [string, string, string][] = []
  nextWeekDates.forEach((wd) =>
    TIMES.forEach((t) =>
      nextSlots.push(getSlotContent(nextEntries, wd.label, t, nextDayStatuses, projects)),
    ),
  )

  const allSlots = [...thisSlots, ...nextSlots]
  const newStrings: string[] = []
  allSlots.forEach(([d, e, f]) => {
    newStrings.push(d || '')
    newStrings.push(e || '')
    newStrings.push(f || '')
  })

  const usedPids = [...new Set(entries.map((e) => e.projectId).filter(Boolean))]
  const fallback = usedPids
    .map((pid) => {
      const p = projects.find((pr) => pr.id === Number(pid))
      return p ? `□ ${p.name}` : ''
    })
    .filter(Boolean)
    .join('\n')

  const nextUsedPids = [...new Set(nextEntries.map((e) => e.projectId).filter(Boolean))]
  const nextFallback = nextUsedPids
    .map((pid) => {
      const p = projects.find((pr) => pr.id === Number(pid))
      return p ? `□ ${p.name}` : ''
    })
    .filter(Boolean)
    .join('\n')

  const fixedUpdates: Record<number, string> = {
    16: `소속/직급/성명: ${user.dept} / ${user.rank} / ${user.name} `,
    22: `작성일시: ${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일 `,
    34: summary?.thisWeek || fallback,
    40: summary?.nextWeek || nextFallback,
    17: weekDates[0].label,
    18: weekDates[1].label,
    19: weekDates[2].label,
    20: weekDates[3].label,
    21: weekDates[4].label,
    41: nextWeekDates[0].label,
    42: nextWeekDates[1].label,
    43: nextWeekDates[2].label,
    44: nextWeekDates[3].label,
    45: nextWeekDates[4].label,
  }

  // Decode base64 template
  const bstr = atob(TEMPLATE_B64)
  const bytes = new Uint8Array(bstr.length)
  for (let i = 0; i < bstr.length; i++) bytes[i] = bstr.charCodeAt(i)
  const zip = await JSZip.loadAsync(bytes.buffer)

  // 1. Update sharedStrings.xml
  let ssXml = await zip.file('xl/sharedStrings.xml')!.async('string')
  const siMatches = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)]
  Object.entries(fixedUpdates).forEach(([idxStr, newVal]) => {
    const idx = parseInt(idxStr)
    if (siMatches[idx]) {
      ssXml = ssXml.replace(
        siMatches[idx][0],
        `<si><t xml:space="preserve">${xe(newVal)}</t></si>`,
      )
    }
  })
  const appendStr = newStrings
    .map((s) => `<si><t xml:space="preserve">${xe(s)}</t></si>`)
    .join('')
  ssXml = ssXml.replace(/<\/sst>/, appendStr + '</sst>')
  const totalCount = 46 + newStrings.length
  ssXml = ssXml
    .replace(/count="\d+"/, `count="${totalCount}"`)
    .replace(/uniqueCount="\d+"/, `uniqueCount="${totalCount}"`)
  zip.file('xl/sharedStrings.xml', ssXml)

  // 2. Update sheet1.xml
  let sheetXml = await zip.file('xl/worksheets/sheet1.xml')!.async('string')
  Object.entries(CELL_TO_IDX).forEach(([cellAddr, newIdx]) => {
    const re = new RegExp(`(<c r="${cellAddr}"[^>]*>)<v>\\d+<\\/v>`, 'g')
    sheetXml = sheetXml.replace(re, `$1<v>${newIdx}</v>`)
  })
  zip.file('xl/worksheets/sheet1.xml', sheetXml)

  // 3. Download
  const outBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })
  const blob = new Blob([new Uint8Array(outBytes).buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `솔루션개발본부_주간보고_${ds}_${user.name}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
