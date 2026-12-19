import React, { useState } from 'react'
import { Check, Eraser, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'

export const TINT = ['#fae59f', '#d1ecdf', '#ffd9ca', '#e0dcfc', '#d5e9fe', '#fffdf5']
export const TINT_NAMES = ['暖黄', '青瓷', '浅杏', '淡紫', '晴蓝', '素白']

export const SHAPES = [
  ['square', '方纸'],
  ['fold', '折角'],
  ['tab', '页签'],
  ['strip', '窄纸条'],
]
export const VALID_SHAPES = new Set(SHAPES.map(([k]) => k))

export const MARKS = ['circle', 'diamond', 'triangle', 'square', 'hex', 'star']
export const VALID_MARKS = new Set(MARKS)

export const DEFAULT_LEGEND = [
  { id: 'dao', label: '道', color: 0, mark: 'circle' },
  { id: 'fa', label: '法', color: 1, mark: 'diamond' },
  { id: 'shu', label: '术', color: 4, mark: 'triangle' },
  { id: 'qi', label: '器', color: 2, mark: 'square' },
]

export const ART_GROUPS = [
  {
    name: '思考动作',
    items: [
      ['clue', '找线索'],
      ['fork', '做选择'],
      ['knot', '卡住'],
      ['puzzle', '联系'],
      ['flip', '翻面'],
      ['steps', '步骤'],
      ['loop', '迭代'],
      ['scale', '权衡'],
      ['split', '拆解'],
      ['filter', '筛选'],
      ['bulb', '灵感'],
      ['stop', '停一下'],
    ],
  },
  {
    name: '表达与记录',
    items: [
      ['talk', '对话'],
      ['book', '阅读'],
      ['pen', '写作'],
      ['note', '便签'],
      ['megaphone', '表达'],
      ['math', '推演'],
      ['camera', '镜头'],
      ['clap', '开拍'],
      ['scene', '画面'],
    ],
  },
  {
    name: '结构与日常',
    items: [
      ['blocks', '模块'],
      ['chain', '链条'],
      ['box', '打包'],
      ['arrows', '方向'],
      ['computer', '电脑'],
      ['bird', '飞鸟'],
      ['planet', '视角'],
      ['mug', '歇一下'],
      ['corn', '例子'],
    ],
  },
]

export const ALL_ARTS = ART_GROUPS.flatMap((g) => g.items.map(([id]) => id))
export const ALL_ART_SET = new Set([...ALL_ARTS, 'none'])

export const REL_KINDS = [
  ['example', '举例', '具体例子'],
  ['cause', '导致', '因果推进'],
  ['counter', '反例', '反驳例外'],
  ['add', '补充', '延续延伸'],
  ['define', '定义', '解释归类'],
  ['contrast', '对比', '对照转折'],
  ['question', '疑问', '待验质疑'],
]
export const VALID_REL_ICONS = new Set(REL_KINDS.map(([id]) => id))
export const PRESET_REL_LABELS = new Set([
  '举例', '导致', '反例', '补充', '定义', '对比', '疑问',
  '原因', '例子', '转折', '延伸',
])

export function sanitizeLegend(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return undefined
  const seen = new Set()
  const items = []
  for (let i = 0; i < raw.items.length && items.length < 6; i++) {
    const it = raw.items[i]
    if (!it || typeof it !== 'object') continue
    const id = typeof it.id === 'string' && it.id.trim() ? it.id.trim().slice(0, 24) : ''
    const label = typeof it.label === 'string' ? it.label.trim().slice(0, 8) : ''
    if (!id || !label || seen.has(id)) continue
    seen.add(id)
    const c = Number(it.color)
    const color = Number.isInteger(c) && c >= 0 && c < TINT.length ? c : (i % TINT.length)
    const mark = VALID_MARKS.has(it.mark) ? it.mark : MARKS[i % MARKS.length]
    items.push({ id, label, color, mark })
  }
  return items.length ? { items } : undefined
}

export function TagMark({ mark = 'circle', size = 10 }) {
  return (
    <svg className="tagMark" width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
      {mark === 'circle' && <circle cx="6" cy="6" r="4.1" fill="currentColor" />}
      {mark === 'diamond' && <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />}
      {mark === 'triangle' && <polygon points="6,1.3 11,10.2 1,10.2" fill="currentColor" />}
      {mark === 'square' && <rect x="2" y="2" width="8" height="8" rx="1.2" fill="currentColor" />}
      {mark === 'hex' && <polygon points="6,1.2 10.4,3.6 10.4,8.4 6,10.8 1.6,8.4 1.6,3.6" fill="none" stroke="currentColor" strokeWidth="1.9" />}
      {mark === 'star' && <polygon points="6,0.8 7.5,4.4 11.2,6 7.5,7.6 6,11.2 4.5,7.6 0.8,6 4.5,4.4" fill="currentColor" />}
    </svg>
  )
}

export function RelIcon({ id, size = 15 }) {
  return (
    <svg className="relIcon" width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {id === 'example' && <>
        <circle cx="4" cy="5.5" r="1.5" fill="currentColor" stroke="none" />
        <path d="M8.5 5.5h6M4 10h10.5M4 14h7" />
      </>}
      {id === 'cause' && <>
        <path d="M3 12.5h5V5.5h6.5" />
        <path d="M11.5 2.5L15 5.5l-3.5 3" />
      </>}
      {id === 'counter' && <>
        <circle cx="9" cy="9" r="6.5" />
        <path d="M4.6 13.4L13.4 4.6" strokeWidth="2.3" />
      </>}
      {id === 'add' && <>
        <circle cx="9" cy="9" r="6.5" />
        <path d="M9 5.8v6.4M5.8 9h6.4" />
      </>}
      {id === 'define' && <>
        <path d="M3.5 6.8h11M3.5 11.2h11" strokeWidth="2.2" />
      </>}
      {id === 'contrast' && <>
        <path d="M3 6.2h11M11 3.3l3 2.9-3 2.9" />
        <path d="M15 11.8H4M7 8.9l-3 2.9 3 2.9" />
      </>}
      {id === 'question' && <>
        <path d="M6.4 6.5a2.8 2.8 0 1 1 4.6 2.2c-.9.7-2 1.2-2 2.5" />
        <circle cx="9" cy="14.6" r="1.2" fill="currentColor" stroke="none" />
      </>}
    </svg>
  )
}

export function PaperSample({ shape = 'square', color = 0 }) {
  const fill = TINT[color] ?? TINT[0]
  return (
    <svg className="paperSample" width="52" height="36" viewBox="0 0 52 36" aria-hidden="true">
      {shape === 'square' && <rect x="4" y="6" width="44" height="26" rx="2.5" fill={fill} stroke="#263430" strokeWidth="1.8" />}
      {shape === 'fold' && <>
        <polygon points="4,6 38,6 48,16 48,32 4,32" fill={fill} stroke="#263430" strokeWidth="1.8" strokeLinejoin="round" />
        <polygon points="38,6 38,16 48,16" fill="#fffdf5" stroke="#263430" strokeWidth="1.6" strokeLinejoin="round" />
      </>}
      {shape === 'tab' && <>
        <path d="M4 11V6q0-2 2-2h14q2 0 3 2l2 5h21q2 0 2 2v19H4Z" fill={fill} stroke="#263430" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M8 7.5h11" stroke="#263430" strokeWidth="1.4" strokeLinecap="round" />
      </>}
      {shape === 'strip' && <>
        <rect x="4" y="10" width="44" height="18" rx="2" fill={fill} stroke="#263430" strokeWidth="1.8" />
        <rect x="4" y="10" width="5.5" height="18" rx="1" fill="#263430" />
      </>}
    </svg>
  )
}

export function PaperStylePicker({ color, shape = 'square', onColor, onShape }) {
  const curShape = VALID_SHAPES.has(shape) ? shape : 'square'
  return (
    <div className="stkBlock">
      <div className="stkSwatches">
        {TINT.map((bg, i) => (
          <button
            type="button"
            key={bg}
            className={'stkSwatch' + (color === i ? ' on' : '')}
            style={{ background: bg }}
            aria-label={'纸色 ' + TINT_NAMES[i]}
            title={TINT_NAMES[i]}
            onClick={() => onColor(i)}
          >
            {color === i && <Check size={14} strokeWidth={2.8} />}
          </button>
        ))}
      </div>
      <div className="stkShapes">
        {SHAPES.map(([id, name]) => (
          <button
            type="button"
            key={id}
            className={'stkShapeBtn' + (curShape === id ? ' on' : '')}
            onClick={() => onShape(id)}
          >
            <PaperSample shape={id} color={Number.isInteger(color) ? color : 0} />
            <span>{name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function LegendSection({ legendItems, activeTag, onPickTag, onChangeLegend, compact = false }) {
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState({})
  const items = Array.isArray(legendItems) ? legendItems : []

  const enableDefault = () => onChangeLegend({ items: DEFAULT_LEGEND.map((x) => ({ ...x })) })
  const addItem = () => {
    const idx = items.length
    if (idx >= 6) return
    const next = [...items, {
      id: 'tag-' + Date.now().toString(36).slice(-4) + idx,
      label: '分类' + (idx + 1),
      color: idx % TINT.length,
      mark: MARKS[idx % MARKS.length],
    }]
    onChangeLegend({ items: next })
    setEditing(true)
  }
  const updateItem = (id, patch) => {
    onChangeLegend({ items: items.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  }
  const removeItem = (id) => {
    const next = items.filter((x) => x.id !== id)
    onChangeLegend(next.length ? { items: next } : null)
  }

  return (
    <div className="stkSec">
      <div className="stkSecHead">
        <b>{compact ? '纸签分类' : '纸色与纸签分类'}</b>
        {items.length > 0 && (
          <div className="stkSecActs">
            {onPickTag && activeTag && (
              <button type="button" className="stkTagClear" onClick={() => onPickTag('', null)}>
                <X size={12} />去掉纸签
              </button>
            )}
            <button type="button" className={'stkMiniLink' + (editing ? ' on' : '')} onClick={() => setEditing(!editing)}>
              <SlidersHorizontal size={12} />{editing ? '完成编辑' : '改图例'}
            </button>
          </div>
        )}
      </div>

      {!items.length ? (
        <div className="stkEmptyLegend">
          <button type="button" className="stkPresetBtn" onClick={enableDefault}>
            启用「道·法·术·器」
          </button>
          <button type="button" className="stkSubBtn" onClick={addItem}>
            <Plus size={14} />自建
          </button>
        </div>
      ) : (
        <>
          <div className="stkTagBar">
            {items.map((it) => {
              const on = activeTag === it.id
              return (
                <button
                  type="button"
                  key={it.id}
                  className={'stkTagChip' + (on ? ' on' : '')}
                  style={{ '--chip': TINT[it.color] ?? TINT[0] }}
                  onClick={() => onPickTag?.(on ? '' : it.id, it.color)}
                  title={onPickTag ? (on ? '再点取消纸签' : '设为「' + it.label + '」') : it.label}
                >
                  <span className="stkChipTone"><TagMark mark={it.mark} size={10} /></span>
                  <span>{it.label}</span>
                </button>
              )
            })}
          </div>

          {editing && (
            <div className="stkLegendEdit">
              {items.map((it) => {
                const val = it.id in drafts ? drafts[it.id] : it.label
                return (
                  <div key={it.id} className="stkLegendRow">
                    <button
                      type="button"
                      className="stkIconCycle"
                      title="换图形印记（灰阶也能分）"
                      onClick={() => updateItem(it.id, { mark: MARKS[(MARKS.indexOf(it.mark) + 1) % MARKS.length] })}
                    >
                      <TagMark mark={it.mark} size={12} />
                    </button>
                    <input
                      maxLength={8}
                      value={val}
                      placeholder="名称"
                      onChange={(e) => {
                        const raw = e.target.value.slice(0, 8)
                        setDrafts((p) => ({ ...p, [it.id]: raw }))
                        const clean = raw.trim()
                        if (clean) updateItem(it.id, { label: clean })
                      }}
                      onBlur={() => {
                        const clean = (val || '').trim().slice(0, 8) || '分类'
                        setDrafts((p) => { const c = { ...p }; delete c[it.id]; return c })
                        if (clean !== it.label) updateItem(it.id, { label: clean })
                      }}
                    />
                    <button
                      type="button"
                      className="stkColorCycle"
                      style={{ background: TINT[it.color] ?? TINT[0] }}
                      title="换颜色"
                      onClick={() => updateItem(it.id, { color: (it.color + 1) % TINT.length })}
                    />
                    <button
                      type="button"
                      className="stkDropItem"
                      title="删掉这枚"
                      onClick={() => removeItem(it.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )
              })}
              <div className="stkLegendEditFoot">
                {items.length < 6 && (
                  <button type="button" className="stkSubBtn" onClick={addItem}>
                    <Plus size={13} />加一枚
                  </button>
                )}
                <button type="button" className="stkClearAll" onClick={() => { onChangeLegend(null); setEditing(false) }}>
                  清空图例
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function ArtPicker({ value, color = 0, onPick, renderArt }) {
  const cur = value === 'none' ? 'none' : (value || 'note')
  return (
    <div className="stkSec">
      <div className="stkSecHead">
        <b>插画（这件事讲什么）</b>
        <button
          type="button"
          className={'stkMiniLink' + (cur === 'none' ? ' on' : '')}
          onClick={() => onPick('none')}
        >
          <Eraser size={12} />不要图
        </button>
      </div>
      {ART_GROUPS.map((grp) => (
        <div key={grp.name} className="stkArtGrp">
          <small>{grp.name}</small>
          <div className="stkArtGrid">
            {grp.items.map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={'stkArtBtn' + (cur === id ? ' on' : '')}
                aria-label={label}
                onClick={() => onPick(id)}
              >
                {renderArt(id, color)}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function RelationPicker({ icon, onPick, onClear, compact = false }) {
  return (
    <div className="stkSec">
      <div className="stkSecHead">
        <b>关系图案</b>
        {icon && (
          <button type="button" className="stkMiniLink" onClick={onClear}>
            <Eraser size={12} />清除图案
          </button>
        )}
      </div>
      <div className={'stkRelGrid' + (compact ? ' compact' : '')}>
        {REL_KINDS.map(([id, label, desc]) => (
          <button
            type="button"
            key={id}
            className={'stkRelBtn' + (icon === id ? ' on' : '') + (id === 'counter' ? ' isCounter' : '')}
            onClick={() => onPick(id, label)}
          >
            <RelIcon id={id} size={16} />
            <span className="stkRelText">
              <strong>{label}</strong>
              {!compact && <small>{desc}</small>}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function StickerPanel({
  chosen,
  activeEdge,
  sourceCard,
  targetCard,
  legendItems,
  renderArt,
  clip,
  onPatchCards,
  onChangeLegend,
  onPickRelation,
  onPatchEdge,
  onOpenEdgeText,
}) {
  if (activeEdge) {
    const d = activeEdge.data || {}
    return (
      <div className="scrollPad stkBody">
        <div className="stkCtx wireCtx">
          <small>已选连线</small>
          <strong>{clip(sourceCard?.data?.title || '便签', 11)} → {clip(targetCard?.data?.title || '便签', 11)}</strong>
          {d.label && <span className="stkCurLabel">当前：{d.label}</span>}
        </div>
        <RelationPicker
          icon={d.icon || ''}
          onPick={(id, label) => onPickRelation(activeEdge, id, label)}
          onClear={() => onPatchEdge(activeEdge.id, { icon: '' })}
        />
        <div className="stkSec">
          <div className="stkSecHead"><b>线的样式</b></div>
          <div className="stkLineMode">
            <button type="button" className={!d.guess ? 'on' : ''} onClick={() => onPatchEdge(activeEdge.id, { guess: false })}>
              实线 · 确认
            </button>
            <button type="button" className={d.guess ? 'on' : ''} onClick={() => onPatchEdge(activeEdge.id, { guess: true })}>
              虚线 · 试连
            </button>
          </div>
          <button type="button" className="stkSubBtn stkFullBtn" onClick={() => onOpenEdgeText(activeEdge.id)}>
            改关系名或写说明…
          </button>
        </div>
      </div>
    )
  }

  if (chosen.length > 0) {
    const first = chosen[0]
    const d = first.data || {}
    const multi = chosen.length > 1
    const activeArt = d.artPicked ? (d.art || 'note') : (d.origin === '聊天摘录' && d.refs?.length && d.refs.every((r) => r.by === '我') ? 'talk' : (d.art || 'note'))
    return (
      <div className="scrollPad stkBody">
        <div className="stkCtx">
          <small>{multi ? `已选 ${chosen.length} 张卡（点按批量贴上）` : '已选卡片'}</small>
          <strong>{multi ? chosen.slice(0, 2).map((c) => clip(c.data?.title || '便签', 9)).join('、') : (clip(d.title || '无标题便签', 18))}</strong>
        </div>

        <LegendSection
          legendItems={legendItems}
          activeTag={d.tag || ''}
          compact
          onPickTag={(tagId, tagColor) => onPatchCards({ tag: tagId || '', ...(tagId && Number.isInteger(tagColor) ? { color: tagColor } : {}) })}
          onChangeLegend={onChangeLegend}
        />

        <div className="stkSec">
          <div className="stkSecHead"><b>纸色与纸型</b></div>
          <PaperStylePicker
            color={d.color ?? 0}
            shape={d.shape || 'square'}
            onColor={(color) => onPatchCards({ color })}
            onShape={(shape) => onPatchCards({ shape })}
          />
        </div>

        <ArtPicker
          value={activeArt}
          color={d.color ?? 0}
          renderArt={renderArt}
          onPick={(art) => onPatchCards({ art, artPicked: true })}
        />
      </div>
    )
  }

  return (
    <div className="scrollPad stkBody">
      <div className="stkCtx emptyCtx">
        <strong>点一张卡，或一条连线</strong>
        <p>选卡就能换纸样、贴分类纸签、贴手绘插画；选线就能标关系。</p>
      </div>
      <LegendSection
        legendItems={legendItems}
        onChangeLegend={onChangeLegend}
      />
      <div className="stkSec stkTip">
        <b>小提示</b>
        <p>手写笔点纸样工具不会在画布留墨；收起后缩放画布，全局轮廓依然清楚。</p>
      </div>
    </div>
  )
}
