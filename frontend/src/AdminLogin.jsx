
import { useState } from 'react'

const API = 'http://localhost:5000'

function AdminLogin({ onLogin, onBack }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleLogin(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const response = await fetch(`${API}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username, password })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Login failed')
      }

      localStorage.setItem('adminToken', data.token)
      onLogin()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="admin-login-page">
      <header className="admin-login-header">
        <button className="admin-login-brand" onClick={onBack}>
          <span>♻</span> CleanTrack
        </button>

        <button className="admin-back-button" onClick={onBack}>
          ← Back to Home
        </button>
      </header>

      <section className="admin-login-section">
        <div className="complaint-card admin-login-card">
          <div className="admin-login-icon">🔐</div>

          <span className="admin-login-tag">ADMINISTRATION</span>
          <h2>Welcome</h2>
          <p>Sign in to manage CleanTrack complaints.</p>

          <form onSubmit={handleLogin}>
            <label>Username</label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="Enter username"
              required
            />

            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />

            {error && <p className="admin-login-error">{error}</p>}

            <button
              className="primary-button"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Login →'}
            </button>
          </form>
        </div>
      </section>

      <footer className="admin-login-footer">
        CleanTrack · Building cleaner communities 🌿
      </footer>
    </main>
  )
}

export default AdminLogin
