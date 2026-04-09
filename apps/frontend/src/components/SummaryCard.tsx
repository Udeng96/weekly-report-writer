'use client'

import { useState } from 'react'
import { useUpsertSummary } from '@/hooks/useWeeks'
import type { Entry, Project } from '@weekly/shared'

interface Props {
  weekKey: string
  summary?: { thisWeek?: string; nextWeek?: string } | null
  entries: Entry[]
  nextEntries?: Entry[]
  projects: Project[]
}

export function SummaryCard({ weekKey, summary, entries, nextEntries = [], projects }: Props) {
  const upsert = useUpsertSummary()
  const [loading, setLoading] = useState(false)
  const [apiKey] = useState(() => typeof window !== 'undefined' ? localStorage.getItem('anthropic_api_key') || '' : '')
  const [showKeyInput, setShowKeyInput] = useState(false)
  const [keyInput, setKeyInput] = useState(apiKey)

  const saveKey = () => {
    localStorage.setItem('anthropic_api_key', keyInput)
    setShowKeyInput(false)
  }

  const handleAiSummary = async () => {
    const key = localStorage.getItem('anthropic_api_key') || ''
    if (!key) { setShowKeyInput(true); return }
    setLoading(true)
    try {
      const getProject = (id?: number) => projects.find(p => p.id === id)
      const treeToText = (tree: any[]): string => {
        const lines: string[] = []
        tree?.forEach(l1 => {
          if (l1.text) lines.push(` - ${l1.text}`)
        })
        return lines.join('\n')
      }
      const entriesToText = (list: Entry[]) => list.map(e => {
        const p = e.projectId ? getProject(e.projectId) : null
        const prefix = p ? `□ ${p.name}` : e.customProjectName ? `□ ${e.customProjectName}` : ''
        return [e.dateLabel, e.timeSlot, prefix, treeToText(e.tree as any)].filter(Boolean).join(' ')
      }).join('\n')

      const thisText = entriesToText(entries)
      const nextText = entriesToText(nextEntries)

      const prompt = `아래 업무 내용을 주간보고서 형식으로 정리해주세요.

[규칙]
- 내용을 임의로 요약하거나 바꾸지 말고, 입력된 내용을 그대로 정리만 할 것
- plain text만 출력. 마크다운(**, *, ## 등) 절대 금지
- 3단계 구조만 사용:
  □ 프로젝트명
  - 업무 내용
- 이 2단계 외에 다른 기호나 들여쓰기 사용 금지
- +, *, : 등 하위 단계 절대 사용 금지
- 프로젝트별로 묶어서 정리

[금주 업무 내용]
${thisText || '(입력된 내용 없음)'}

[차주 업무 내용]
${nextText || '(입력된 내용 없음)'}

형식:
===금주실적===
□ 프로젝트명
- 업무 내용
  + 세부 내용

===차주계획===
□ 프로젝트명
- 업무 내용`

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: 4096, messages: [{ role: 'user', content: prompt }] }),
      })
      const data = await res.json()
      const responseText = data.content?.find((b: any) => b.type === 'text')?.text || ''
      const thisMatch = responseText.match(/===금주실적===\n([\s\S]*?)(?=\n===차주계획===|$)/)
      const nextMatch = responseText.match(/===차주계획===\n([\s\S]*?)$/)
      await upsert.mutateAsync({
        weekKey,
        thisWeek: thisMatch ? thisMatch[1].trim() : summary?.thisWeek,
        nextWeek: nextMatch ? nextMatch[1].trim() : summary?.nextWeek,
      })
    } catch (e) {
      console.error(e)
    }
    setLoading(false)
  }

  return (
    <div className="card border border-indigo-100">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-primary">📋 업무 요약</h3>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowKeyInput(v => !v)}
            className={`text-xs px-2.5 py-1 rounded-md font-semibold border ${apiKey ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
            {apiKey ? '🔑 키 등록됨' : '🔑 키 필요'}
          </button>
          <button onClick={handleAiSummary} disabled={loading}
            className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50">
            {loading ? '✨ 요약 중...' : '✨ AI 요약'}
          </button>
        </div>
      </div>

      {showKeyInput && (
        <div className="bg-indigo-50 rounded-xl p-3 mb-4">
          <p className="text-xs text-gray-500 mb-2">Anthropic API 키 입력</p>
          <div className="flex gap-2">
            <input type="password" className="input text-xs flex-1" placeholder="sk-ant-..."
              value={keyInput} onChange={e => setKeyInput(e.target.value)} />
            <button onClick={saveKey} className="btn-primary text-xs px-3">저장</button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <p className="text-xs font-bold text-gray-500 mb-1.5">
            <span className="badge bg-indigo-100 text-indigo-700">금주 업무 실적</span>
          </p>
          <textarea
            className="input text-xs min-h-[80px] resize-y leading-relaxed"
            placeholder="AI 요약 생성 또는 직접 입력"
            value={summary?.thisWeek || ''}
            onChange={e => upsert.mutate({ weekKey, thisWeek: e.target.value, nextWeek: summary?.nextWeek })}
          />
        </div>
        <div>
          <p className="text-xs font-bold text-gray-500 mb-1.5">
            <span className="badge bg-green-100 text-green-700">차주 업무 계획</span>
          </p>
          <textarea
            className="input text-xs min-h-[80px] resize-y leading-relaxed"
            placeholder="AI 요약 생성 또는 직접 입력"
            value={summary?.nextWeek || ''}
            onChange={e => upsert.mutate({ weekKey, thisWeek: summary?.thisWeek, nextWeek: e.target.value })}
          />
        </div>
      </div>
    </div>
  )
}
