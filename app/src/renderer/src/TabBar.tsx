export type TabKey = 'tasks' | 'notes' | 'calendar' | 'settings'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'tasks', label: '任务' },
  { key: 'notes', label: '笔记' },
  { key: 'calendar', label: '日历' },
  { key: 'settings', label: '设置' }
]

function TabIcon({ tab }: { tab: TabKey }) {
  if (tab === 'tasks') {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3 4h3M3 8h3M3 12h3M8 4h5M8 8h5M8 12h5"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (tab === 'notes') {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3.2 3.2h9.6v7.2l-2.5 2.4H3.2V3.2Z"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M10.3 12.8v-2.4h2.5M5.5 6h5M5.5 8.4h3.2"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (tab === 'calendar') {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M2.6 4.4h10.8v9H2.6zM2.6 6.9h10.8M5.7 2.6v2.6M10.3 2.6v2.6"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.8 4.6h10.4M2.8 8h10.4M2.8 11.4h10.4"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="6.1" cy="4.6" r="1.5" fill="currentColor" />
      <circle cx="10.1" cy="8" r="1.5" fill="currentColor" />
      <circle cx="5.3" cy="11.4" r="1.5" fill="currentColor" />
    </svg>
  )
}

type TabBarProps = {
  active: TabKey
  onChange: (tab: TabKey) => void
}

export function TabBar({ active, onChange }: TabBarProps) {
  return (
    <nav className="tabbar" aria-label="主视图">
      {TABS.map((tab) => (
        <button
          className={`tab ${active === tab.key ? 'active' : ''}`}
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange(tab.key)}
        >
          <span className="tab-icon">
            <TabIcon tab={tab.key} />
          </span>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}
