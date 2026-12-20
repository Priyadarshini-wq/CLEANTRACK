
import { useEffect, useMemo, useState } from 'react'
import './AdminDashboard.css'
import ComplaintMap from './ComplaintMap'

const API = 'http://localhost:5000'
const PAGE_SIZE = 4
function AuthenticatedPhoto({ filename, alt, className, label, preview = true }) {
  const [imageUrl, setImageUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = null

    const controller = new AbortController()

    async function loadPhoto() {
      try {
        const token = localStorage.getItem('adminToken')

        const response = await fetch(
          `${API}/uploads/${encodeURIComponent(filename)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          throw new Error(
            response.status === 401
              ? 'Admin session expired. Please log in again.'
              : 'Unable to load photo.'
          )
        }

        const blob = await response.blob()
        objectUrl = URL.createObjectURL(blob)

        if (active) {
          setImageUrl(objectUrl)
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') {
          setError(err.message)
        }
      }
    }

    if (filename) {
      loadPhoto()
    }

    return () => {
      active = false
      controller.abort()

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [filename])

  if (error) {
    return <p className="dashboard-error">{error}</p>
  }

  if (!imageUrl) {
    return <p>Loading photo...</p>
  }

  return (
    <a
      className={className}
      href={imageUrl}
      target="_blank"
      rel="noreferrer"
    >
      {preview && (
        <img
          src={imageUrl}
          alt={alt}
          loading="lazy"
        />
      )}

      <span>{label}</span>
    </a>
  )
}

function getPriority(category) {
  const value = (category || '').toLowerCase()

  if (value.includes('illegal dumping') || value.includes('overflow')) {
    return 'High'
  }

  if (
    value.includes('uncollected') ||
    value.includes('not collected') ||
    value.includes('missed collection')
  ) {
    return 'Medium'
  }

  return 'Low'
}

function AdminDashboard({ onBack }) {
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [activeTab, setActiveTab] = useState('Overview')
  const [page, setPage] = useState(1)

 async function fetchComplaints(isManualRefresh = false) {
  try {
    if (isManualRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    setError('')

    const response = await fetch(`${API}/api/complaints`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('adminToken')}`
      }
    })

    if (response.status === 401) {
      localStorage.removeItem('adminToken')
      onBack()
      return
    }

    if (!response.ok) {
      throw new Error('Unable to load complaints')
    }

    const data = await response.json()

    if (!Array.isArray(data)) {
      throw new Error('Invalid complaints data received')
    }

    setComplaints(data)
  } catch (err) {
    setError(err.message || 'Unable to refresh dashboard')
  } finally {
    setLoading(false)
    setRefreshing(false)
  }
}

  useEffect(() => {
    fetchComplaints()

    const interval = setInterval(fetchComplaints, 600000)

    return () => clearInterval(interval)
  }, [])

  async function updateStatus(id, status) {
    try {
      const response = await fetch(`${API}/api/complaints/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('adminToken')}`
        },
        body: JSON.stringify({ status })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Status update failed')
      }

      setComplaints(items =>
        items.map(item =>
          item.id === id
            ? { ...item, status: data.new_status || status }
            : item
        )
      )
    } catch (err) {
      alert(err.message)
      fetchComplaints()
    }
  }
  async function deleteComplaint(id) {
  const confirmed = window.confirm(
    'Are you sure you want to permanently delete this resolved complaint and its photos?'
  )

  if (!confirmed) return

  try {
    const response = await fetch(`${API}/api/complaints/${id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('adminToken')}`
      }
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Unable to delete complaint')
    }

    setComplaints(items => items.filter(item => item.id !== id))

    alert('Resolved complaint deleted successfully.')
  } catch (err) {
    alert(err.message)
    fetchComplaints()
  }
}

  function exportComplaints() {
    if (!complaints.length) {
      alert('No complaints available to export.')
      return
    }

    const columns = Object.keys(complaints[0])

    const quote = value =>
      `"${String(value ?? '').replace(/"/g, '""')}"`

    const csv =
      '\uFEFF' +
      [
        columns.map(quote).join(','),
        ...complaints.map(row =>
          columns.map(key => quote(row[key])).join(',')
        )
      ].join('\n')

    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    )

    const link = document.createElement('a')
    link.href = url
    link.download = 'CleanTrack_Complaints.csv'
    link.click()

    URL.revokeObjectURL(url)
  }

  const total = complaints.length
  const pending = complaints.filter(c => c.status === 'Pending').length
  const progress = complaints.filter(c => c.status === 'In Progress').length
  const resolved = complaints.filter(c => c.status === 'Resolved').length

  const resolutionRate = total
    ? Math.round((resolved / total) * 100)
    : 0

  const categoryEntries = Object.entries(
    complaints.reduce((stats, complaint) => {
      const category = complaint.category || 'Unspecified'
      stats[category] = (stats[category] || 0) + 1
      return stats
    }, {})
  ).sort((a, b) => b[1] - a[1])

  const filteredComplaints = useMemo(() => {
    return complaints.filter(c => {
      const term = search.toLowerCase()

      const matchesSearch = [
        c.complaint_id,
        c.location,
        c.address,
        c.category,
        c.description
      ].some(value =>
        String(value || '').toLowerCase().includes(term)
      )

      return (
        matchesSearch &&
        (filter === 'All' || c.status === filter) &&
        (priorityFilter === 'All' ||
          getPriority(c.category) === priorityFilter)
      )
    })
  }, [complaints, search, filter, priorityFilter])

  const pageCount = Math.max(
    1,
    Math.ceil(filteredComplaints.length / PAGE_SIZE)
  )

  const visibleComplaints = filteredComplaints.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  )

  function changeTab(tab) {
    setActiveTab(tab)
    setPage(1)
  }

  const tabs = [
    { name: 'Overview', icon: '▦' },
    { name: 'Complaints', icon: '▤' },
    { name: 'Analytics', icon: '◔' },
    { name: 'Locations', icon: '⌖' }
  ]

  return (
    <div className="admin-page">

      <aside className="admin-sidebar">
        <button className="admin-brand" onClick={onBack}>
          ♻ <span>CleanTrack</span>
        </button>

        <p className="admin-label">ADMIN WORKSPACE</p>

        <nav className="admin-side-nav">
          {tabs.map(tab => (
            <button
              key={tab.name}
              className={activeTab === tab.name ? 'active' : ''}
              onClick={() => changeTab(tab.name)}
            >
              <span>{tab.icon}</span>
              {tab.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-actions">
         <button
  onClick={() => fetchComplaints(true)}
  disabled={refreshing}
>
  {refreshing ? '↻ Refreshing...' : '↻ Refresh data'}
</button>

          <button
            onClick={() => {
              localStorage.removeItem('adminToken')
              onBack()
            }}
          >
            ⇥ Log out
          </button>
        </div>

        <div className="sidebar-bottom">
          <p>CleanTrack Management</p>
          <small>Community Waste Monitoring</small>
        </div>
      </aside>

      <main className="admin-main">

        <header className="admin-header">
          <div>
            <p className="admin-label">CLEANTRACK / ADMIN</p>

            <h1>
              {activeTab === 'Locations'
                ? 'Complaint Locations'
                : activeTab}
            </h1>

            <p className="admin-subtitle">
              {activeTab === 'Overview'
                ? 'Your community waste activity at a glance.'
                : activeTab === 'Complaints'
                ? 'Review reports and update their progress.'
                : activeTab === 'Analytics'
                ? 'Understand trends across submitted reports.'
                : 'Explore where reports have been submitted.'}
            </p>
          </div>

         <button
  className="refresh-button"
  onClick={() => fetchComplaints(true)}
  disabled={refreshing}
>
  {refreshing ? '↻ Refreshing...' : '↻ Refresh'}
</button>
        </header>

        {error && (
          <p className="dashboard-error">{error}</p>
        )}

        {loading && complaints.length === 0 ? (
          <p className="dashboard-message">
            Loading your dashboard...
          </p>
        ) : (
          <>

            {activeTab === 'Overview' && (
              <>
                <section className="dashboard-stats">

                  <div className="dashboard-card">
                    <span>▤</span>
                    <p>Total complaints</p>
                    <h2>{total}</h2>
                  </div>

                  <div className="dashboard-card pending-card">
                    <span>◷</span>
                    <p>Pending</p>
                    <h2>{pending}</h2>
                  </div>

                  <div className="dashboard-card progress-card">
                    <span>↗</span>
                    <p>In progress</p>
                    <h2>{progress}</h2>
                  </div>

                  <div className="dashboard-card resolved-card">
                    <span>✓</span>
                    <p>Resolved</p>
                    <h2>{resolved}</h2>
                  </div>

                </section>

                <section className="overview-grid">

                  <article className="admin-panel resolution-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Resolution progress</h2>
                        <p>Overall complaint resolution rate</p>
                      </div>
                      <strong>{resolutionRate}%</strong>
                    </div>

                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${resolutionRate}%` }}
                      />
                    </div>

                    <p className="muted-text">
                      {resolved} of {total} complaints resolved
                    </p>
                  </article>

                  <article className="admin-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Recent complaints</h2>
                        <p>Latest reports from your community</p>
                      </div>

                      <button
                        className="text-action"
                        onClick={() => changeTab('Complaints')}
                      >
                        View all →
                      </button>
                    </div>

                    {complaints.slice(0, 3).length ? (
                      complaints.slice(0, 3).map(c => (
                        <div className="recent-row" key={c.id}>
                          <div>
                            <strong>{c.complaint_id}</strong>
                            <span>{c.category || 'Waste report'}</span>
                          </div>

                          <span className={`status-badge status-${(c.status || 'Pending').toLowerCase().replace(' ', '-')}`}>
                            {c.status}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="muted-text">
                        No complaints submitted yet.
                      </p>
                    )}
                  </article>

                </section>
              </>
            )}

            {activeTab === 'Complaints' && (
              <section className="admin-panel complaints-panel">

                <div className="panel-heading">
                  <div>
                    <h2>Waste complaints</h2>
                    <p>
                      {filteredComplaints.length} reports found ·
                      Showing {PAGE_SIZE} per page
                    </p>
                  </div>

                  <button
                    className="export-btn"
                    onClick={exportComplaints}
                  >
                    ↓ Export CSV
                  </button>
                </div>

                <div className="table-controls">
                  <input
                    placeholder="Search ID, location, category..."
                    value={search}
                    onChange={e => {
                      setSearch(e.target.value)
                      setPage(1)
                    }}
                  />

                  <select
                    value={filter}
                    onChange={e => {
                      setFilter(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option>All</option>
                    <option>Pending</option>
                    <option>In Progress</option>
                    <option>Resolved</option>
                  </select>

                  <select
                    value={priorityFilter}
                    onChange={e => {
                      setPriorityFilter(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option>All</option>
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                </div>

                {visibleComplaints.length ? (
                  <div className="complaint-card-list">
                    {visibleComplaints.map(c => (
                      <article
                        className="admin-complaint-card"
                        key={c.id}
                      >

                        <div className="complaint-card-top">
                          <div>
                            <span className="complaint-id">
                              {c.complaint_id}
                            </span>
                            <h3>{c.category || 'Waste complaint'}</h3>
                          </div>

                          <span className={`priority-badge priority-${getPriority(c.category).toLowerCase()}`}>
                            {getPriority(c.category)} priority
                          </span>
                        </div>

                        <div className="geo-summary">
  <p className="complaint-location">
    📍 {c.address || c.location || 'Location not provided'}
  </p>

  {c.latitude != null && c.longitude != null && (
    <details className="geo-details">
      <summary>View GPS details</summary>

      <div className="geo-details-content">
        <p><strong>Latitude:</strong> {Number(c.latitude).toFixed(6)}</p>
        <p><strong>Longitude:</strong> {Number(c.longitude).toFixed(6)}</p>

        {c.accuracy != null && (
          <p><strong>Accuracy:</strong> {c.accuracy} metres</p>
        )}

        {c.captured_at && (
          <p><strong>Captured:</strong> {c.captured_at}</p>
        )}

        <a
          href={`https://www.google.com/maps/search/?api=1&query=${c.latitude},${c.longitude}`}
          target="_blank"
          rel="noreferrer"
        >
          Open exact GPS location ↗
        </a>
      </div>
    </details>
  )}
</div>
{(c.stamped_photo || c.photo) && (
  <div className="complaint-image-section">

    <AuthenticatedPhoto
      filename={c.stamped_photo || c.photo}
      alt="GPS-stamped waste complaint"
      className="complaint-image-link"
      label={
        c.stamped_photo
          ? 'View GPS-stamped photo ↗'
          : 'View complaint photo ↗'
      }
    />

    {c.photo && c.stamped_photo && (
      <AuthenticatedPhoto
        filename={c.photo}
        alt="Original waste complaint"
        className="original-photo-link"
        label="View original photo ↗"
        preview={false}
      />
    )}

  </div>
)}
                        <div className="complaint-card-bottom">

                          <div>
                            <span className={`status-badge status-${(c.status || 'Pending').toLowerCase().replace(' ', '-')}`}>
                              {c.status || 'Pending'}
                            </span>

                            <small>
                              {c.created_at || 'Date unavailable'}
                            </small>
                          </div>

                          <div className="complaint-actions">
  <label>
    Update status

    <select
      className="status-select"
      value={c.status || 'Pending'}
      onChange={e =>
        updateStatus(c.id, e.target.value)
      }
    >
      <option>Pending</option>
      <option>In Progress</option>
      <option>Resolved</option>
    </select>
  </label>

  {c.status === 'Resolved' && (
    <button
      className="delete-complaint-btn"
      onClick={() => deleteComplaint(c.id)}
    >
      Delete
    </button>
  )}
</div>

                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="dashboard-message">
                    No complaints match your search or filters.
                  </p>
                )}

                <div className="pagination">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                  >
                    ← Previous
                  </button>

                  <span>
                    Page {page} of {pageCount}
                  </span>

                  <button
                    disabled={page >= pageCount}
                    onClick={() =>
                      setPage(p => Math.min(pageCount, p + 1))
                    }
                  >
                    Next →
                  </button>
                </div>

              </section>
            )}

            {activeTab === 'Analytics' && (
              <section className="analytics-section">

                <article className="admin-panel analytics-card">
                  <h2>Resolution rate</h2>
                  <strong className="resolution-value">
                    {resolutionRate}%
                  </strong>

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${resolutionRate}%` }}
                    />
                  </div>

                  <p className="muted-text">
                    {resolved} out of {total} complaints resolved
                  </p>
                </article>

                <article className="admin-panel analytics-card">
                  <h2>Complaints by status</h2>

                  {[
                    { name: 'Pending', value: pending, color: '#d99a24' },
                    { name: 'In Progress', value: progress, color: '#3186c7' },
                    { name: 'Resolved', value: resolved, color: '#16834c' }
                  ].map(item => (
                    <div className="chart-row" key={item.name}>
                      <div className="chart-label">
                        <span>{item.name}</span>
                        <strong>{item.value}</strong>
                      </div>

                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${total ? item.value / total * 100 : 0}%`,
                            background: item.color
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </article>

                <article className="admin-panel analytics-card category-analytics">
                  <h2>Waste categories</h2>

                  {categoryEntries.length ? (
                    categoryEntries.map(([category, count]) => (
                      <div className="chart-row" key={category}>
                        <div className="chart-label">
                          <span>{category}</span>
                          <strong>{count}</strong>
                        </div>

                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${total ? count / total * 100 : 0}%`,
                              background: '#3186c7'
                            }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="muted-text">
                      No category data available yet.
                    </p>
                  )}
                </article>

              </section>
            )}

            {activeTab === 'Locations' && (
              <section className="admin-panel locations-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Reported waste locations</h2>
                    <p>Map of citizen-submitted complaint locations.</p>
                  </div>
                </div>

                <ComplaintMap complaints={complaints} />
              </section>
            )}

          </>
        )}

        <footer className="admin-footer">
          © 2026 CleanTrack · Community Waste Monitoring
        </footer>

      </main>

      <nav className="admin-mobile-nav">
        {tabs.map(tab => (
          <button
            key={tab.name}
            className={activeTab === tab.name ? 'active' : ''}
            onClick={() => changeTab(tab.name)}
          >
            <span>{tab.icon}</span>
            <small>{tab.name}</small>
          </button>
        ))}
      </nav>

    </div>
  )
}

export default AdminDashboard
