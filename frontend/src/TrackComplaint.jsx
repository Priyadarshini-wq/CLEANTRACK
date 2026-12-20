
import { useState } from 'react'

const API = 'http://localhost:5000'

function TrackComplaint() {
  const [complaintId, setComplaintId] = useState('')
  const [complaint, setComplaint] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const statusSteps = ['Pending', 'In Progress', 'Resolved']

  const currentStep = statusSteps.indexOf(complaint?.status)

  async function handleTrack(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setComplaint(null)

    try {
      const response = await fetch(
        `${API}/api/complaints/track/${encodeURIComponent(complaintId.trim())}`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Complaint not found')
      }

      setComplaint(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="form-section">
      <div className="complaint-card">
        <h2>Track Your Complaint</h2>
        <p>Enter your Complaint ID to check its current status.</p>

        <form onSubmit={handleTrack}>
          <label>Complaint ID</label>
          <input
            value={complaintId}
            onChange={e => setComplaintId(e.target.value)}
            placeholder="Example: CT-A12B34CD"
            required
          />

          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? 'Checking...' : 'Track Complaint →'}
          </button>
        </form>

        {error && <p style={{ color: 'red' }}>{error}</p>}

        {complaint && (
          <div className="success-message">
            <h3>{complaint.complaint_id}</h3>

            <p><strong>Category:</strong> {complaint.category}</p>
            <p><strong>Date:</strong> {complaint.created_at}</p>
            <div style={{ margin: '20px 0' }}>
  <h3>Complaint Progress</h3>

  <div style={{
    display: 'flex',
    justifyContent: 'space-between',
    gap: '5px',
    marginTop: '15px'
  }}>
    {statusSteps.map((step, index) => (
      <div key={step} style={{
        flex: 1,
        textAlign: 'center'
      }}>
        <div style={{
          width: '25px',
          height: '25px',
          borderRadius: '50%',
          margin: 'auto',
          background: currentStep >= index ? '#16834a' : '#d5d5d5',
          color: 'white',
          lineHeight: '25px'
        }}>
          {currentStep >= index ? '✓' : index + 1}
        </div>

        <small>{step}</small>
      </div>
    ))}
  </div>

  <p>
    <strong>Current Status:</strong> {complaint.status}
  </p>
</div>

          </div>
        )}
      </div>
    </section>
  )
}

export default TrackComplaint
