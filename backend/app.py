
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.utils import secure_filename
import sqlite3
import os
import uuid
import hmac
from dotenv import load_dotenv
from datetime import datetime
from functools import wraps
from PIL import Image
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired


# Load private configuration from backend/.env
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

app = Flask(__name__)

SECRET_KEY = os.getenv("CLEANTRACK_SECRET_KEY")
ADMIN_USERNAME = os.getenv("CLEANTRACK_ADMIN_USERNAME")
ADMIN_PASSWORD = os.getenv("CLEANTRACK_ADMIN_PASSWORD")

if not SECRET_KEY or not ADMIN_USERNAME or not ADMIN_PASSWORD:
    raise RuntimeError(
        "Missing required CleanTrack security settings in .env"
    )

app.config["SECRET_KEY"] = SECRET_KEY

token_serializer = URLSafeTimedSerializer(SECRET_KEY)


# Verify administrator authentication token
def admin_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")

        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Admin login required"}), 401

        token = auth_header.split(" ", 1)[1]

        try:
            admin_data = token_serializer.loads(
                token,
                max_age=28800
            )

            if (
                admin_data.get("role") != "admin"
                or admin_data.get("username") != ADMIN_USERNAME
            ):
                return jsonify({"error": "Invalid admin token"}), 401

        except (BadSignature, SignatureExpired):
            return jsonify({"error": "Invalid or expired admin token"}), 401

        return function(*args, **kwargs)

    return wrapper
CORS(
    app,
    resources={
        r"/api/.*": {
            "origins": [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174"
],
            "allow_headers": [
                "Content-Type",
                "Authorization"
            ],
            "methods": [
                "GET",
                "POST",
                "PATCH",
                "DELETE",
                "OPTIONS"
            ]
        },
        r"/uploads/.*": {
           "origins": [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174"
],
            "allow_headers": [
                "Content-Type",
                "Authorization"
            ],
            "methods": [
                "GET",
                "OPTIONS"
            ]
        }
    }
)

# Database and upload settings
DATABASE = "cleantrack.db"
UPLOAD_FOLDER = "uploads"

app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
# Validate uploaded image contents, not just filename extensions
ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}

def valid_image(file):
    filename = secure_filename(file.filename or "")

    if "." not in filename:
        return False

    extension = filename.rsplit(".", 1)[1].lower()

    if extension not in ALLOWED_EXTENSIONS:
        return False

    try:
        file.stream.seek(0)

        image = Image.open(file.stream)

        if image.format not in {"JPEG", "PNG", "WEBP"}:
            return False

        image.verify()
        file.stream.seek(0)

        return True

    except Exception:
        file.stream.seek(0)
        return False

# Create database table
def init_db():
    conn = sqlite3.connect(DATABASE)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS complaints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            complaint_id TEXT UNIQUE,
            location TEXT NOT NULL,
            description TEXT NOT NULL,
            category TEXT NOT NULL,
            photo TEXT NOT NULL,
            status TEXT DEFAULT 'Pending',
            created_at TEXT
        )
    """)

    # Add GPS and geotagged photo columns to existing database
    columns = [
        row[1] for row in conn.execute(
            "PRAGMA table_info(complaints)"
        ).fetchall()
    ]

    new_columns = {
        "stamped_photo": "TEXT",
        "latitude": "REAL",
        "longitude": "REAL",
        "accuracy": "REAL",
        "address": "TEXT",
        "captured_at": "TEXT"
    }

    for column, data_type in new_columns.items():
        if column not in columns:
            conn.execute(
                f"ALTER TABLE complaints ADD COLUMN {column} {data_type}"
            )


    conn.commit()
    conn.close()


# Home route
@app.route("/")
def home():
    return jsonify({
        "message": "Welcome to CleanTrack Backend!",
        "status": "Running successfully"
    })


# Health check
@app.route("/api/health")
def health():
    return jsonify({
        "status": "success",
        "message": "CleanTrack server is working!"
    })


# Submit complaint

@app.route("/api/complaints", methods=["POST"])
def submit_complaint():
    location = request.form.get("location", "").strip()
    description = request.form.get("description", "").strip()
    category = request.form.get("category", "").strip()

    photo = request.files.get("photo")
    stamped_photo = request.files.get("stamped_photo")

    latitude = request.form.get("latitude")
    longitude = request.form.get("longitude")
    accuracy = request.form.get("accuracy")
    address = request.form.get("address", "").strip()
    captured_at = request.form.get("captured_at", "").strip()

    if not all([location, description, category, photo,
                stamped_photo, latitude, longitude,
                accuracy, address, captured_at]):
        return jsonify({
            "error": "Please provide all complaint and GPS evidence details"
        }), 400

    try:
        latitude = float(latitude)
        longitude = float(longitude)
        accuracy = float(accuracy)

        if not (-90 <= latitude <= 90):
            raise ValueError()

        if not (-180 <= longitude <= 180):
            raise ValueError()

        if accuracy < 0:
            raise ValueError()

        # Ensure the supplied timestamp is a valid ISO date/time
        datetime.fromisoformat(captured_at.replace("Z", "+00:00"))

    except (ValueError, TypeError):
        return jsonify({
            "error": "Invalid GPS coordinates, accuracy or capture time"
        }), 400
        # Validate both complaint photographs
    if not valid_image(photo) or not valid_image(stamped_photo):
        return jsonify({
            "error": "Invalid image. Please upload a valid JPG, PNG or WEBP photo."
        }), 400

    

    complaint_id = "CT-" + uuid.uuid4().hex[:8].upper()

    original_extension = secure_filename(photo.filename).rsplit(".", 1)[1].lower()
    stamped_extension = secure_filename(stamped_photo.filename).rsplit(".", 1)[1].lower()

    original_filename = f"{uuid.uuid4().hex}.{original_extension}"
    stamped_filename = f"{uuid.uuid4().hex}.{stamped_extension}"

    photo.save(os.path.join(UPLOAD_FOLDER, original_filename))
    stamped_photo.save(os.path.join(UPLOAD_FOLDER, stamped_filename))

    conn = sqlite3.connect(DATABASE)

    try:
        conn.execute("""
            INSERT INTO complaints (
                complaint_id, location, description, category,
                photo, status, created_at,
                stamped_photo, latitude, longitude,
                accuracy, address, captured_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            complaint_id,
            location,
            description,
            category,
            original_filename,
            "Pending",
            datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            stamped_filename,
            latitude,
            longitude,
            accuracy,
            address,
            captured_at
        ))

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()

    return jsonify({
        "status": "success",
        "message": "GPS complaint submitted successfully!",
        "complaint_id": complaint_id
    }), 201
# Public complaint tracking — limited information only
@app.route("/api/complaints/track/<complaint_id>", methods=["GET"])
def track_complaint(complaint_id):

    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row

    complaint = conn.execute("""
        SELECT complaint_id, category, status, created_at
        FROM complaints
        WHERE complaint_id = ?
    """, (complaint_id,)).fetchone()

    conn.close()

    if complaint is None:
        return jsonify({
            "error": "Complaint not found. Please check your Complaint ID."
        }), 404

    return jsonify(dict(complaint)), 200

# Admin Login
@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = request.get_json(silent=True) or {}

    username = data.get("username", "")
    password = data.get("password", "")

    if not isinstance(username, str) or not isinstance(password, str):
        return jsonify({
            "success": False,
            "error": "Invalid username or password"
        }), 401

    if (
        hmac.compare_digest(username, ADMIN_USERNAME)
        and hmac.compare_digest(password, ADMIN_PASSWORD)
    ):
        token = token_serializer.dumps({
            "username": username,
            "role": "admin"
        })

        return jsonify({
            "success": True,
            "message": "Login successful",
            "token": token
        }), 200

    return jsonify({
        "success": False,
        "error": "Invalid username or password"
    }), 401


# Get all complaints
@app.route("/api/complaints", methods=["GET"])
@admin_required
def get_complaints():

    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row

    complaints = conn.execute(
        "SELECT * FROM complaints ORDER BY id DESC"
    ).fetchall()

    conn.close()

    return jsonify([dict(row) for row in complaints])


# Update complaint status

# Update complaint status
@app.route("/api/complaints/<int:complaint_id>", methods=["PATCH"])
@admin_required
def update_complaint(complaint_id):

    data = request.get_json(silent=True) or {}
    new_status = data.get("status")

    allowed_statuses = [
        "Pending",
        "In Progress",
        "Resolved"
    ]

    if new_status not in allowed_statuses:
        return jsonify({
            "error": "Invalid complaint status"
        }), 400

    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row

    complaint = conn.execute(
        "SELECT * FROM complaints WHERE id = ?",
        (complaint_id,)
    ).fetchone()

    if complaint is None:
        conn.close()
        return jsonify({
            "error": "Complaint not found"
        }), 404

    conn.execute(
        "UPDATE complaints SET status = ? WHERE id = ?",
        (new_status, complaint_id)
    )

    conn.commit()
    conn.close()

    return jsonify({
        "status": "success",
        "message": "Complaint status updated successfully!",
        "complaint_id": complaint_id,
        "new_status": new_status
    }), 200
@app.route("/api/complaints/<int:complaint_id>", methods=["DELETE"])
@admin_required
def delete_complaint(complaint_id):
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute(
        "SELECT status, photo, stamped_photo FROM complaints WHERE id = ?",
        (complaint_id,)
    )
    complaint = cursor.fetchone()

    if complaint is None:
        conn.close()
        return jsonify({"error": "Complaint not found"}), 404

    if complaint["status"] != "Resolved":
        conn.close()
        return jsonify({
            "error": "Only resolved complaints can be deleted"
        }), 403

    photos = [complaint["photo"], complaint["stamped_photo"]]

    cursor.execute(
        "DELETE FROM complaints WHERE id = ?",
        (complaint_id,)
    )

    conn.commit()
    conn.close()

    for photo in photos:
        if photo:
            photo_path = os.path.join(app.config["UPLOAD_FOLDER"], photo)
            if os.path.isfile(photo_path):
                os.remove(photo_path)

    return jsonify({"message": "Resolved complaint deleted successfully"})


# Serve complaint photographs to authenticated administrators only
@app.route("/uploads/<filename>")
@admin_required
def uploaded_file(filename):
    from flask import send_from_directory, abort

    safe_filename = secure_filename(filename)

    if not safe_filename or safe_filename != filename:
        abort(404)

    return send_from_directory(
        app.config["UPLOAD_FOLDER"],
        safe_filename
    )
if __name__ == "__main__":
    init_db()

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=False
    )
