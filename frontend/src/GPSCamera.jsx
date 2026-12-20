
import { useEffect, useRef, useState } from 'react'

const API = 'http://localhost:5000'

const GPS_TARGET_ACCURACY = 100
const GPS_WAIT_LIMIT = 20000
const MAP_WAIT_LIMIT = 2500


// --------------------------------------------------
// GPS TRACKING
// --------------------------------------------------


function getPositionForCapture(bestPositionRef) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GPS is not supported by this browser.'))
      return
    }

    const current = bestPositionRef.current

    if (current?.coords.accuracy <= GPS_TARGET_ACCURACY) {
      resolve(current)
      return
    }

    let finished = false
    let timer
    let interval

    const finish = (position) => {
      if (finished) return

      finished = true
      clearTimeout(timer)
      clearInterval(interval)
      resolve(position)
    }

    timer = setTimeout(() => {
      const latest = bestPositionRef.current

      if (latest) {
        finish(latest)
      } else {
        finished = true
        clearInterval(interval)
        reject(new Error(
          'GPS signal unavailable. Please try outdoors.'
        ))
      }
    }, GPS_WAIT_LIMIT)

    interval = setInterval(() => {
      const latest = bestPositionRef.current

      if (latest?.coords.accuracy <= GPS_TARGET_ACCURACY) {
        finish(latest)
      }
    }, 300)
  })
}


  
// --------------------------------------------------
// ADDRESS LOOKUP WITH TIME LIMIT
// --------------------------------------------------

async function getReadableAddress(latitude, longitude) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)

  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
      { signal: controller.signal }
    )

    if (!response.ok) {
      throw new Error('Address service unavailable')
    }

    const data = await response.json()
    const parts = data.address || {}

    const readableParts = [
      parts.house_number,
      parts.road || parts.pedestrian || parts.footway,
      parts.neighbourhood || parts.suburb || parts.residential,
      parts.village || parts.town || parts.city,
      parts.district || parts.county,
      parts.state,
      parts.postcode,
      parts.country
    ]

    return readableParts
      .filter(Boolean)
      .filter((value, index, array) => array.indexOf(value) === index)
      .join(', ') || data.display_name ||
      `GPS Location: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
  } catch (error) {
    console.warn('Address lookup:', error.message)

    return `GPS Location: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
  } finally {
    clearTimeout(timer)
  }
}

// --------------------------------------------------
// FAST MINI MAP
// --------------------------------------------------


async function drawMiniMap(ctx, latitude, longitude, x, y, size) {
  const zoom = 15
  const tileSize = 256

  const latRad = latitude * Math.PI / 180
  const worldSize = tileSize * Math.pow(2, zoom)

  const centerX = (longitude + 180) / 360 * worldSize
  const centerY =
    (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2 * worldSize

  const firstTileX = Math.floor((centerX - size / 2) / tileSize)
  const lastTileX = Math.floor((centerX + size / 2) / tileSize)
  const firstTileY = Math.floor((centerY - size / 2) / tileSize)
  const lastTileY = Math.floor((centerY + size / 2) / tileSize)

  const tilePromises = []

  for (let tileX = firstTileX; tileX <= lastTileX; tileX++) {
    for (let tileY = firstTileY; tileY <= lastTileY; tileY++) {
      const image = new Image()
      image.crossOrigin = 'anonymous'

      tilePromises.push(new Promise(resolve => {
       const timeout = setTimeout(() => resolve(null), MAP_WAIT_LIMIT)

        image.onload = () => {
          clearTimeout(timeout)
          resolve({ image, tileX, tileY })
        }

        image.onerror = () => {
          clearTimeout(timeout)
          resolve(null)
        }

        image.src =
          `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`
      }))
    }
  }

  const loadedTiles = await Promise.all(tilePromises)

  ctx.save()

  // Map background
  ctx.fillStyle = '#dce8df'
  ctx.fillRect(x, y, size, size)

  ctx.beginPath()
  ctx.rect(x, y, size, size)
  ctx.clip()

  // Draw available map tiles
  loadedTiles.forEach(tile => {
    if (!tile) return

    const tileLeft = tile.tileX * tileSize
    const tileTop = tile.tileY * tileSize

    const drawX = x + size / 2 - centerX + tileLeft
    const drawY = y + size / 2 - centerY + tileTop

    try {
      ctx.drawImage(tile.image, drawX, drawY, tileSize, tileSize)
    } catch (error) {
      console.warn('Map tile could not be drawn:', error)
    }
  })

  // Centre location pin
  const pinX = x + size / 2
  const pinY = y + size / 2

  ctx.fillStyle = '#dc2626'
  ctx.beginPath()
  ctx.arc(pinX, pinY, size * 0.075, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(pinX, pinY, size * 0.027, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  // Map border
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.strokeRect(x, y, size, size)

  // Attribution
  ctx.fillStyle = '#ffffff'
  ctx.font = '10px Arial'
  ctx.textAlign = 'left'
  ctx.fillText('© OpenStreetMap', x + 4, y + size - 5)
}

async function drawCleanTrackWatermark(
  ctx,
  canvas,
  latitude,
  longitude,
  accuracy,
  address,
  capturedAt
) {
  const width = canvas.width
  const height = canvas.height

  const padding = Math.max(16, width * 0.025)
  const fontSize = Math.max(14, width * 0.018)

  const panelHeight = Math.min(
    300,
    Math.max(230, height * 0.38)
  )

  const panelTop = height - panelHeight

  const mapSize = Math.min(
    150,
    panelHeight - padding * 2,
    width * 0.27
  )

  const mapX = width - mapSize - padding
  const mapY = panelTop + (panelHeight - mapSize) / 2

  // Dark green watermark panel
  ctx.fillStyle = 'rgba(5, 35, 25, 0.94)'
  ctx.fillRect(0, panelTop, width, panelHeight)

  // CleanTrack logo symbol
  const logoX = padding + 15
  const logoY = panelTop + padding + 15

  ctx.fillStyle = '#22c55e'
  ctx.beginPath()
  ctx.arc(logoX, logoY, 15, 0, Math.PI * 2)
  ctx.fill()

  // Check mark
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.beginPath()
  ctx.moveTo(logoX - 7, logoY)
  ctx.lineTo(logoX - 2, logoY + 5)
  ctx.lineTo(logoX + 8, logoY - 6)
  ctx.stroke()

  // Brand name
  ctx.textAlign = 'left'
  ctx.fillStyle = '#a7f3c0'
  ctx.font = `bold ${fontSize * 1.15}px Arial`

  ctx.fillText(
    'CLEANTRACK',
    padding + 40,
    logoY + fontSize * 0.35
  )

  ctx.fillStyle = '#d1fae5'
  ctx.font = `${fontSize * 0.55}px Arial`

  ctx.fillText(
    'GEO-TAGGED WASTE REPORT',
    padding + 40,
    logoY + fontSize * 1.05
  )

  // Details area
  const textX = padding
  const textWidth = mapX - padding - textX
  let currentY = panelTop + padding + 65

  const lineHeight = fontSize * 1.25
  const smallFont = Math.max(11, fontSize * 0.66)

  function drawLine(label, value) {
    ctx.fillStyle = '#a7f3c0'
    ctx.font = `bold ${smallFont}px Arial`
    ctx.fillText(label, textX, currentY)

    ctx.fillStyle = '#ffffff'
    ctx.font = `${smallFont}px Arial`

    const labelWidth = ctx.measureText(label).width
    ctx.fillText(
      value,
      textX + labelWidth + 5,
      currentY,
      Math.max(10, textWidth - labelWidth - 5)
    )

    currentY += lineHeight
  }

  drawLine(
    'GPS:',
    `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
  )

  drawLine(
    'ACCURACY:',
    `Approximately ${Math.round(accuracy)} metres`
  )

  const date = new Date(capturedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'Asia/Kolkata'
  })

  drawLine('CAPTURED:', date)

  // Address with automatic wrapping
  ctx.fillStyle = '#a7f3c0'
  ctx.font = `bold ${smallFont}px Arial`
  ctx.fillText('LOCATION:', textX, currentY)

  currentY += lineHeight * 0.9

  ctx.fillStyle = '#ffffff'
  ctx.font = `${smallFont}px Arial`

  const words = address.split(' ')
  let line = ''

  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word

    if (ctx.measureText(testLine).width > textWidth) {
      if (line) {
        ctx.fillText(line, textX, currentY)
        currentY += lineHeight * 0.85
      }
      line = word
    } else {
      line = testLine
    }
  }

  if (line) {
    ctx.fillText(line, textX, currentY)
  }

  // Mini location map
  await drawMiniMap(
    ctx,
    latitude,
    longitude,
    mapX,
    mapY,
    mapSize
  )

  // Bottom divider
  ctx.strokeStyle = 'rgba(167, 243, 192, 0.45)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(padding, height - 12)
  ctx.lineTo(width - padding, height - 12)
  ctx.stroke()
}


// --------------------------------------------------
// MAIN CAMERA
// --------------------------------------------------

function GPSCamera({ onCapture }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const bestPositionRef = useRef(null)
  const gpsWatchRef = useRef(null)

  const [streaming, setStreaming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  // Start GPS as soon as the camera is opened.
  function startGPS() {
    if (!navigator.geolocation || gpsWatchRef.current !== null) return

    gpsWatchRef.current = navigator.geolocation.watchPosition(
      position => {
        const previous = bestPositionRef.current

        if (
          !previous ||
          position.coords.accuracy < previous.coords.accuracy
        ) {
          bestPositionRef.current = position
        }
      },
      error => {
        console.warn('GPS update:', error.message)
      },
     {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 25000
}
    )
  }

  function stopGPS() {
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current)
      gpsWatchRef.current = null
    }
  }

  // Open rear camera.
  async function openCamera() {
    try {
      setError('')
      startGPS()

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access requires HTTPS or localhost.')
      }

      let stream

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        })
      } catch (firstError) {
        if (
          firstError.name === 'NotFoundError' ||
          firstError.name === 'OverconstrainedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false
          })
        } else {
          throw firstError
        }
      }

      streamRef.current = stream
      setStreaming(true)
    } catch (err) {
      stopGPS()

      if (err.name === 'NotAllowedError') {
        setError('Please allow camera permission.')
      } else if (err.name === 'NotReadableError') {
        setError('Camera is being used by another application.')
      } else {
        setError(err.message || 'Unable to open camera.')
      }
    }
  }

  useEffect(() => {
    if (streaming && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [streaming])

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null

    stopGPS()
    setStreaming(false)
  }

  // --------------------------------------------------
  // CAPTURE PHOTO
  // --------------------------------------------------

 
async function capturePhoto() {
  setLoading(true)
  setError('')

  let previewUrl = null

  try {
    const video = videoRef.current

    if (!video || !video.videoWidth) {
      throw new Error('Camera is not ready.')
    }

    // Start GPS and capture photo at the same time.
    setStage('Capturing photograph...')
    const positionPromise = getPositionForCapture(bestPositionRef)

    const capturedAt = new Date().toISOString()

    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / video.videoWidth)

    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)

    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    const originalBlob = await new Promise(resolve =>
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    )

    if (!originalBlob) {
      throw new Error('Photo capture failed.')
    }

    const originalFile = new File(
      [originalBlob],
      `cleantrack-original-${Date.now()}.jpg`,
      { type: 'image/jpeg' }
    )

    // Prepare GPS information.
    setStage('Preparing location...')

    const position = await positionPromise
    const latitude = position.coords.latitude
    const longitude = position.coords.longitude
    const accuracy = position.coords.accuracy

    // Get readable address.
    const address = await getReadableAddress(latitude, longitude)

    // Add GPS watermark.
    setStage('Preparing CleanTrack GPS watermark...')

    await drawCleanTrackWatermark(
      ctx,
      canvas,
      latitude,
      longitude,
      accuracy,
      address,
      capturedAt
    )

    const stampedBlob = await new Promise(resolve =>
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    )

    if (!stampedBlob) {
      throw new Error('Could not create GPS-stamped photo.')
    }

    const stampedFile = new File(
      [stampedBlob],
      `cleantrack-geotagged-${Date.now()}.jpg`,
      { type: 'image/jpeg' }
    )

    const captured = {
      originalFile,
      stampedFile,
      latitude,
      longitude,
      accuracy,
      address,
      capturedAt
    }

    previewUrl = URL.createObjectURL(stampedBlob)

    setResult({
      ...captured,
      preview: previewUrl
    })

    // Send captured photo and GPS information to parent form.
    onCapture(captured)

    stopCamera()
    setStage('')

  } catch (err) {
    console.error('Capture error:', err)

    setError(err.message || 'Could not capture photo and GPS.')

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
  } finally {
    setLoading(false)
    setStage('')
  }
}


  
  function retake() {
    if (result?.preview) {
      URL.revokeObjectURL(result.preview)
    }

    setResult(null)
    onCapture(null)
    openCamera()
  }

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach(track => track.stop())

      if (gpsWatchRef.current !== null) {
        navigator.geolocation?.clearWatch(gpsWatchRef.current)
      }

      if (result?.preview) {
        URL.revokeObjectURL(result.preview)
      }
    }
  }, [])

  // --------------------------------------------------
  // USER INTERFACE
  // --------------------------------------------------

  return (
    <div className="gps-camera">
      <h3>📸 CleanTrack GPS Camera</h3>

      {streaming && (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: '100%', borderRadius: 12 }}
          />

          <button
            type="button"
            onClick={capturePhoto}
            disabled={loading}
          >
            {loading ? stage || 'Processing...' : '📍 Capture Geo-tagged Photo'}
          </button>

          <button type="button" onClick={stopCamera} disabled={loading}>
            Cancel Camera
          </button>
        </>
      )}

      {!streaming && !result && (
        <button type="button" onClick={openCamera}>
          Open GPS Camera
        </button>
      )}

      {loading && <p>⏳ {stage}</p>}

      {result && (
        <>
          <img
            src={result.preview}
            alt="GPS-stamped complaint photograph"
            style={{ width: '100%', borderRadius: 12 }}
          />

          <p>✅ Photo and GPS captured!</p>

         <p>✅ Photo captured and GPS details attached!</p>

          <p>{result.address}</p>

          <p>
            {result.latitude.toFixed(6)}, {result.longitude.toFixed(6)}
          </p>

          <p>
            Accuracy: approximately {Math.round(result.accuracy)} metres
          </p>

          <button type="button" onClick={retake}>
            Retake Photo
          </button>
        </>
      )}

      {error && <p style={{ color: 'red' }}>{error}</p>}
    </div>
  )
}

export default GPSCamera
