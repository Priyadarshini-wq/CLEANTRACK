import { useEffect, useState } from 'react'
import './App.css'
import AdminDashboard from './AdminDashboard'
import GPSCamera from './GPSCamera'
import TrackComplaint from './TrackComplaint'
import AdminLogin from './AdminLogin'

function App() {
  const [liveLocation, setLiveLocation] = useState(null)
  const [locationLoading, setLocationLoading] = useState(true)
  const [locationError, setLocationError] = useState('')
  const [showAdmin, setShowAdmin] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [activeScreen, setActiveScreen] = useState('home')
  const [submitted, setSubmitted] = useState(false)
  const [complaintId, setComplaintId] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [gpsCapture, setGpsCapture] = useState(null)

  useEffect(() => {
  if (!navigator.geolocation) {
    setLocationError('Location is not supported by this browser.')
    setLocationLoading(false)
    return
  }

  let lastLatitude = null
  let lastLongitude = null
  let isActive = true

  const watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const { latitude, longitude } = position.coords
      console.log("CleanTrack GPS:", latitude, longitude)
      console.log("GPS Accuracy:", position.coords.accuracy, "meters")

      // Avoid repeated address requests for nearly identical locations
      if (
        lastLatitude !== null &&
        Math.abs(latitude - lastLatitude) < 0.0005 &&
        Math.abs(longitude - lastLongitude) < 0.0005
      ) {
        return
      }

      lastLatitude = latitude
      lastLongitude = longitude

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
        )

        if (!response.ok) {
          throw new Error('Address lookup failed.')
        }

        const data = await response.json()
        const parts = data.address || {}

        const address = [
          parts.road || parts.pedestrian || parts.footway,
          parts.neighbourhood || parts.suburb || parts.residential,
          parts.city || parts.town || parts.village,
          parts.state,
          parts.postcode ? `PIN: ${parts.postcode}` : null,
          parts.country
        ].filter(Boolean)

        if (isActive) {
          setLiveLocation(address.join(', ') || data.display_name || 'Address unavailable')
          setLocationLoading(false)
          setLocationError('')
        }
      } catch (error) {
        if (isActive) {
          setLocationError('Unable to find your readable address. Please try again.')
          setLocationLoading(false)
        }
      }
    },
    (error) => {
      if (isActive) {
        setLocationError(
          error.code === 1
            ? 'Please allow location access to display your location.'
            : 'Unable to detect your location. Please try again.'
        )
        setLocationLoading(false)
      }
    },
    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 110000
    }
  )

  return () => {
    isActive = false
    navigator.geolocation.clearWatch(watchId)
  }
}, [])
  

  function openScreen(screen) {
    setActiveScreen(screen)
    setErrorMessage('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openReport() {
    setSubmitted(false)
    setErrorMessage('')
    setGpsCapture(null)
    openScreen('report')
  }

  async function handleComplaintSubmit(e) {
    e.preventDefault()

    console.log('SUBMIT BUTTON CLICKED')
console.log('GPS CAPTURE:', gpsCapture)

    if (!gpsCapture) {
      setErrorMessage('Please capture a photograph using the GPS camera.')
      return
    }
   
    const formData = new FormData(e.currentTarget)
    formData.append('photo', gpsCapture.originalFile)
    formData.append('stamped_photo', gpsCapture.stampedFile)

    try {
      const response = await fetch(
        'http://localhost:5000/api/complaints',
        {
          method: 'POST',
          body: formData
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Submission failed')
      }

      setComplaintId(data.complaint_id)
      setErrorMessage('')
      setSubmitted(true)
      setGpsCapture(null)

    } catch (error) {
      setErrorMessage(error.message)
    }
  }

  if (showAdmin) {
    return (
      <AdminDashboard
        onBack={() => setShowAdmin(false)}
      />
    )
  }

  if (showLogin) {
    return (
      <AdminLogin
        onBack={() => setShowLogin(false)}
        onLogin={() => {
          setShowLogin(false)
          setShowAdmin(true)
        }}
      />
    )
  }

  return (
    <div className="app">

    

{activeScreen === 'privacy' && (
  <section className="privacy-page">

    <span className="section-tag">CLEANTRACK • YOUR PRIVACY MATTERS</span>

    <h1>Privacy Policy</h1>

    <p>Last updated: December 2026</p>

    <p>
      CleanTrack respects your privacy. This policy explains
      what information is collected, why it is collected,
      how it is stored and who may access it when you use
      our public waste collection monitoring platform.
    </p>

    <h2>1. About CleanTrack</h2>
    <p>
      CleanTrack is a student-developed public waste collection
      monitoring system designed to make waste reporting,
      location identification and complaint monitoring easier.
      The platform connects citizens with administrators
      responsible for reviewing and managing waste complaints.
    </p>

    <h2>2. Information We Collect</h2>
    <p>When you submit a waste complaint, CleanTrack may collect:</p>
    <ul>
      <li><strong>Complaint details:</strong> Waste description, category and manually entered location.</li>
      <li><strong>Photographs:</strong> Original and GPS-stamped photographs captured using your device camera.</li>
      <li><strong>Location information:</strong> GPS coordinates, location accuracy and readable address.</li>
      <li><strong>Capture information:</strong> Date and time associated with the photograph.</li>
      <li><strong>Complaint identification:</strong> A unique Complaint ID generated for tracking reports.</li>
    </ul>

    <h2>3. Camera and Location Permissions</h2>
    <p>
      CleanTrack may request camera and location permissions
      from your device or browser.
    </p>
    <ul>
      <li>Camera access is used to capture photographs of reported waste.</li>
      <li>Location access is used to identify the geographical location of a complaint.</li>
      <li>GPS accuracy information helps indicate the reliability of the recorded location.</li>
    </ul>
    <p>
      Location coordinates may be used to generate a readable
      address through a reverse-geocoding service. You can
      manage camera and location permissions through your
      device or browser settings. Denying permissions may
      prevent certain reporting features from working.
    </p>

    <h2>4. How We Use Your Information</h2>
    <p>Your information is used to:</p>
    <ul>
      <li>Register and document waste complaints.</li>
      <li>Identify the location of reported waste.</li>
      <li>Display complaint information on the administrator dashboard and map.</li>
      <li>Allow users to track complaint progress.</li>
      <li>Help administrators review complaints and update their status.</li>
      <li>Support the operation and evaluation of the CleanTrack demonstration system.</li>
    </ul>

    <h2>5. Complaint Tracking and Information Visibility</h2>
    <p>
      Each submitted complaint receives a unique Complaint ID.
      Users can enter this identifier on the public tracking
      page to check the progress of their complaint.
    </p>
    <p>
      The current public tracking feature displays limited
      information: the Complaint ID, complaint category,
      submission date and complaint status.
    </p>
    <p>
      GPS coordinates, readable addresses and complaint
      photographs are not displayed through the public
      tracking page. These details are available only
      through authenticated administrator features.
    </p>
    <p>
      Anyone who obtains a valid Complaint ID may be able
      to view the limited tracking information associated
      with it. Avoid sharing your Complaint ID unnecessarily.
    </p>
    <p>
      We recommend avoiding photographs containing people,
      private property, vehicle registration numbers or
      other sensitive personal information.
    </p>

    <h2>6. Data Storage and Retention</h2>
    <p>
      Complaint information is stored in the CleanTrack
      application database. Uploaded photographs are stored
      on the application server.
    </p>
    <p>
      Complaint records may remain stored until deleted
      by an authorised administrator. The current dashboard
      provides an option to delete resolved complaints.
    </p>
    <p>
      CleanTrack does not currently guarantee a fixed
      automatic data deletion period. Backups or other
      copies, if created, may not be deleted at the same time
      as the original record.
    </p>

    <h2>7. Third-Party Services</h2>
    <p>
      CleanTrack uses OpenStreetMap-related services for
      map display and may use the Nominatim service for
      reverse geocoding, which converts geographical
      coordinates into readable addresses.
    </p>
    <p>
      When these features are used, relevant location
      coordinates or map requests may be transmitted to
      the applicable third-party services.
    </p>
    <p>
      These services operate under their own privacy
      policies and usage terms. Users should review the
      applicable third-party policies for further details.
    </p>

    <h2>8. Data Security</h2>
    <p>
      CleanTrack uses administrator authentication and
      access restrictions to protect complaint management
      features and uploaded photographs.
    </p>
    <p>
      The current implementation includes protected
      administrator API routes, restricted access to
      complaint photographs, image file validation and
      authentication for sensitive administrative operations.
    </p>
    <p>
      The application also uses HTTPS in its current
      demonstration configuration. The security of an
      actual deployment depends on its hosting, certificate
      and server configuration.
    </p>
    <p>
      CleanTrack is a student demonstration project and
      cannot guarantee absolute security. Security measures
      may be improved as the project develops. Users should
      avoid submitting confidential or highly sensitive
      information.
    </p>

    <h2>9. Information Sharing</h2>
    <p>
      Complaint information is processed for the operation
      and demonstration of CleanTrack. It is not intended
      to be sold to third parties.
    </p>
    <p>
      Authorised administrators may access complaint details,
      photographs and location information to review and
      manage reports.
    </p>
    <p>
      Public tracking provides only the limited information
      described in Section 5. Certain location-related
      requests may also be processed by third-party mapping
      and address services.
    </p>

    <h2>10. Future Development</h2>
    <p>
      Future versions of CleanTrack may introduce
      AI-assisted waste identification and classification
      to help analyse submitted photographs.
    </p>
    <p>
      This functionality is not currently implemented as
      an active complaint-processing feature. Any future
      introduction of AI-based processing will require
      appropriate privacy disclosures and data protection
      measures.
    </p>

    <h2>11. Your Choices and Contact Information</h2>
    <p>
      You may control camera and location permissions
      through your device or browser settings.
    </p>
    <p>
      If you have questions or wish to request correction
      or deletion of submitted complaint information,
      you may contact the CleanTrack project team.
      Requests will be reviewed by the project team.
      A request does not guarantee that information can
      be immediately or completely deleted.
    </p>

    <div className="privacy-contact">
      <h3>Contact the CleanTrack Team</h3>
      <p>
        Student Project – Public Waste Collection
        Monitoring System
      </p>
      <a href="mailto:nagapriyadarshini53@gmail.com">
        nagapriyadarshini53@gmail.com
      </a>
    </div>

    <p className="privacy-note">
      CleanTrack is a student demonstration project.
      This policy describes the application's current
      data practices and may be updated when its
      functionality or data handling practices change.
    </p>

    <button
      className="primary-button"
      onClick={() => openScreen('home')}
    >
      ← Back to Home
    </button>

  </section>
)}
      {/* Top Navigation */}
      <nav className="navbar">
        <button
  className="brand"
  onClick={() => openScreen('home')}
>
  <span className="brand-mark">C</span>
  <span className="brand-name">CleanTrack</span>
</button>

        <div className="nav-links">
          <button onClick={() => openScreen('home')}>Home</button>
          <button onClick={() => openScreen('about')}>About</button>
          <button onClick={() => openScreen('how')}>How It Works</button>
          <button onClick={() => openScreen('track')}>Track Complaint</button>
        </div>

      <button
  className="nav-button admin-top-button"
  onClick={() => setShowLogin(true)}
>
  ♙ Admin
</button>
        <button
          className="nav-button"
          onClick={openReport}
        >
          Report Waste
        </button>
      </nav>

      {/* HOME SCREEN */}
      {activeScreen === 'home' && (
        <>
          <section className="hero-section">
            <div className="hero-content">
              <span className="tagline">
                🌿 BUILDING CLEANER COMMUNITIES
              </span>

              <h1>
                A Cleaner City
                <br />
                Starts With <span>You.</span>
              </h1>

              <p>
                Together, we can make our neighbourhoods cleaner.
                Report uncollected garbage, track complaints and
                help create a healthier environment for everyone.
              </p>

              <div className="hero-buttons">
                <button
                  className="primary-button"
                  onClick={openReport}
                >
                  Report Garbage →
                </button>

                <button
                  className="secondary-button"
                  onClick={() => openScreen('how')}
                >
                  Learn More
                </button>
              </div>
             <div className="live-location-card">
  <div className="location-icon" aria-hidden="true">
    <span className="location-pin-dot"></span>
  </div>

  <div className="location-details">
    <strong>Your Location:</strong>
    <div className="location-marquee" aria-label={locationLoading
      ? 'Finding your current location...'
      : liveLocation || locationError}>
      <div className="location-marquee-track">
        <span>{locationLoading
          ? 'Finding your current location...'
          : liveLocation || locationError}</span>
        <span aria-hidden="true">{locationLoading
          ? 'Finding your current location...'
          : liveLocation || locationError}</span>
      </div>
    </div>
  </div>
</div>

              <div className="trust-text">
                ♻ Small actions. Cleaner surroundings. Better future.
              </div>
            </div>

            <div className="hero-visual">
              <div className="visual-circle">
                <div className="earth">🌍</div>
                <div className="leaf leaf-one">🌿</div>
                <div className="leaf leaf-two">🍃</div>
                <div className="visual-caption">
                  <strong>Keep it Clean</strong>
                  <span>Keep it Green</span>
                </div>
              </div>
            </div>
          </section>

          <section className="stats-section">
            <div className="stat">
              <h2>24/7</h2>
              <p>Complaint Reporting</p>
            </div>

            <div className="stat">
              <h2>GPS</h2>
              <p>Location Tracking</p>
            </div>

            <div className="stat">
              <h2>100%</h2>
              <p>Community Participation</p>
            </div>
          </section>

          <section className="report-section">
            <h2>See Garbage That Needs Attention?</h2>
            <p>
              Help your community by reporting uncollected waste.
            </p>
            <button
              className="primary-button"
              onClick={openReport}
            >
              Report Waste Now →
            </button>
          </section>
        </>
      )}

      {/* ABOUT SCREEN */}
      {activeScreen === 'about' && (
        <section className="about-section">
          <span className="section-tag">ABOUT CLEANTRACK</span>
          <h2>Technology for a Cleaner Tomorrow</h2>
          <p>
            CleanTrack connects citizens and waste collection
            authorities through one simple digital platform.
            We make garbage reporting, monitoring and tracking
            easier and more transparent.
          </p>

          <div className="about-actions">
            <button
              className="primary-button"
              onClick={openReport}
            >
              Report a Waste Issue →
            </button>
          </div>
        </section>
      )}

      {/* HOW IT WORKS SCREEN */}
      {activeScreen === 'how' && (
        <section className="steps-section">
          <span className="section-tag">SIMPLE PROCESS</span>
          <h2>How CleanTrack Works</h2>

          <div className="steps-grid">
            <div className="step-card">
              <div className="step-icon">📸</div>
              <h3>01. Report</h3>
              <p>Take a photo and report uncollected garbage.</p>
            </div>

            <div className="step-card">
              <div className="step-icon">📍</div>
              <h3>02. Locate</h3>
              <p>Share the location of the waste for easy identification.</p>
            </div>

            <div className="step-card">
              <div className="step-icon">🚛</div>
              <h3>03. Collect</h3>
              <p>Collection teams receive and handle assigned complaints.</p>
            </div>

            <div className="step-card">
              <div className="step-icon">✅</div>
              <h3>04. Resolve</h3>
              <p>Track the complaint until the issue is resolved.</p>
            </div>
          </div>

          <button
            className="primary-button"
            onClick={openReport}
          >
            Get Started →
          </button>
        </section>
      )}

      {/* TRACK COMPLAINT SCREEN */}
      {activeScreen === 'track' && (
        <section className="track-screen">
          <TrackComplaint />
        </section>
      )}

      {/* REPORT SCREEN */}
      {activeScreen === 'report' && (
        <section className="form-section" id="complaint-form">
          <div className="complaint-card">
            <h2>Report a Waste Issue</h2>
            <p>Help us make your neighbourhood cleaner.</p>

            {submitted ? (
              <div className="success-message">
                <h3>✓ Report submitted!</h3>
                <p>Your complaint has been saved successfully.</p>
                <p>
                  Your Complaint ID:
                  <strong>{complaintId}</strong>
                </p>

                <button
                  className="primary-button"
                  onClick={() => openScreen('home')}
                >
                  Back to Home
                </button>
              </div>
            ) : (
              <form onSubmit={handleComplaintSubmit}>

                <label>Waste Location</label>
                <input
                  name="location"
                  type="text"
                  placeholder="Enter area or address"
                  required
                />

                <label>Describe the problem</label>
                <textarea
                  name="description"
                  placeholder="Describe the garbage issue..."
                  required
                />

                <label>Capture Garbage Photograph</label>

                <GPSCamera onCapture={setGpsCapture} />

                <input
                  type="hidden"
                  name="latitude"
                  value={gpsCapture?.latitude ?? ''}
                />

                <input
                  type="hidden"
                  name="longitude"
                  value={gpsCapture?.longitude ?? ''}
                />

                <input
                  type="hidden"
                  name="accuracy"
                  value={gpsCapture?.accuracy ?? ''}
                />

                <input
                  type="hidden"
                  name="address"
                  value={gpsCapture?.address ?? ''}
                />

                <input
                  type="hidden"
                  name="captured_at"
                  value={gpsCapture?.capturedAt ?? ''}
                />

                <label>Complaint Category</label>
                <select name="category" required defaultValue="">
                  <option value="" disabled>Select category</option>
                  <option value="Uncollected Garbage">Uncollected Garbage</option>
                  <option value="Overflowing Dustbin">Overflowing Dustbin</option>
                  <option value="Illegal Dumping">Illegal Dumping</option>
                  <option value="Other">Other</option>
                </select>

                <button
  type="submit"
  className="primary-button"
  disabled={!gpsCapture}
>
  Submit Complaint →
</button>

                <button
                  type="button"
                  className="cancel-button"
                  onClick={() => openScreen('home')}
                >
                  Cancel
                </button>

                {errorMessage && (
                  <p style={{ color: 'red' }}>
                    {errorMessage}
                  </p>
                )}
              </form>
            )}
          </div>
        </section>
            )}

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          className={`mobile-nav-item ${activeScreen === 'home' ? 'active' : ''}`}
          onClick={() => openScreen('home')}
        >
          <span>⌂</span>
          <small>Home</small>
        </button>

        <button
          className={`mobile-nav-item ${activeScreen === 'about' ? 'active' : ''}`}
          onClick={() => openScreen('about')}
        >
          <span>ⓘ</span>
          <small>About</small>
        </button>

        <button
          className={`mobile-nav-item ${activeScreen === 'track' ? 'active' : ''}`}
          onClick={() => openScreen('track')}
        >
          <span>⌕</span>
          <small>Track</small>
        </button>

        <button
          className={`mobile-nav-item ${activeScreen === 'report' ? 'active' : ''}`}
          onClick={openReport}
        >
          <span>＋</span>
          <small>Report</small>
        </button>

        
      </nav>

      {/* FOOTER */}
<footer>
  <h3>♻ CleanTrack</h3>
  <p>Making every neighbourhood a cleaner place.</p>
  <span>© 2026 CleanTrack | Community</span>

  <div className="footer-links">
    <button onClick={() => setActiveScreen('privacy')}>
      Privacy Policy  
    </button>

    <a href="mailto:nagapriyadarshini53@gmail.com">
       Contact Us
    </a>
  </div>
</footer>

    </div>
  )
}

export default App
