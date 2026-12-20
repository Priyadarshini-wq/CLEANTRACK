

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup
} from 'react-leaflet'
const API = 'http://localhost:5000'

import MarkerClusterGroup from 'react-leaflet-cluster'

import 'leaflet/dist/leaflet.css'
import 'react-leaflet-cluster/dist/assets/MarkerCluster.css'
import 'react-leaflet-cluster/dist/assets/MarkerCluster.Default.css'
import { useEffect, useState } from 'react'

import L from 'leaflet'


delete L.Icon.Default.prototype._getIconUrl

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png'
})

function AuthenticatedMapPhoto({ filename }) {
  const [photoUrl, setPhotoUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let objectUrl = null

    async function loadPhoto() {
      try {
        const token = localStorage.getItem('adminToken')

        if (!token) {
          throw new Error('Admin login required')
        }

        const response = await fetch(
          `${API}/uploads/${encodeURIComponent(filename)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        )

        if (!response.ok) {
          throw new Error('Unable to load GPS photograph')
        }

        const blob = await response.blob()
        objectUrl = URL.createObjectURL(blob)

        if (!cancelled) {
          setPhotoUrl(objectUrl)
        } else {
          URL.revokeObjectURL(objectUrl)
        }

      } catch (err) {
        if (!cancelled) {
          setError(err.message)
        }
      }
    }

    loadPhoto()

    return () => {
      cancelled = true

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [filename])

  if (error) {
    return <p>{error}</p>
  }

  if (!photoUrl) {
    return <p>Loading GPS photograph...</p>
  }

 return (
  <div style={{ marginTop: '10px' }}>
    <a
      href={photoUrl}
      target="_blank"
      rel="noreferrer"
    >
      View GPS Photograph ↗
    </a>
  </div>
)
}

function ComplaintMap({ complaints }) {

  const mappedComplaints = complaints.filter(c => {
    const lat = Number(c.latitude)
    const lng = Number(c.longitude)

    return (
      c.latitude !== null &&
      c.longitude !== null &&
      c.latitude !== '' &&
      c.longitude !== '' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    )
  })

  return (
    <section style={{ marginBottom: '30px' }}>

      <h2>📍 Garbage Complaint Locations</h2>

      <p>
        Total reports: {complaints.length} |
        GPS-tagged reports: {mappedComplaints.length}
      </p>

      {mappedComplaints.length === 0 ? (
        <p>No GPS-tagged complaints available yet.</p>
      ) : (

        <MapContainer
          center={[
            Number(mappedComplaints[0].latitude),
            Number(mappedComplaints[0].longitude)
          ]}
          zoom={12}
          style={{
            height: '450px',
            width: '100%',
            borderRadius: '14px'
          }}
        >

          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MarkerClusterGroup
            chunkedLoading
            spiderfyOnMaxZoom
            showCoverageOnHover={false}
            maxClusterRadius={50}
          >

            {mappedComplaints.map(complaint => (

              <Marker
                key={complaint.id}
                position={[
                  Number(complaint.latitude),
                  Number(complaint.longitude)
                ]}
              >

                <Popup>

                  <strong>{complaint.complaint_id}</strong>

                  <p>
                    {complaint.address || complaint.location}
                  </p>

                  <p>Category: {complaint.category}</p>

                  <p>Status: {complaint.status}</p>

                  <p>Captured: {complaint.captured_at || 'Not available'}</p>

                 {complaint.stamped_photo && (
  <AuthenticatedMapPhoto
    filename={complaint.stamped_photo}
  />
)}
{complaint.latitude != null && complaint.longitude != null && (
  <p style={{ marginTop: '10px' }}>
    <a
      href={`https://www.google.com/maps/dir/?api=1&destination=${complaint.latitude},${complaint.longitude}`}
      target="_blank"
      rel="noreferrer"
      style={{
        color: '#16834a',
        fontWeight: 'bold',
        textDecoration: 'none'
      }}
    >
      📍 Navigate to this complaint
    </a>
  </p>
)}


                </Popup>

              </Marker>

            ))}

          </MarkerClusterGroup>

        </MapContainer>

      )}

    </section>
  )
}

export default ComplaintMap
