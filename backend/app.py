
import os
import uuid
import hmac
from datetime import datetime, timezone, timedelta
from functools import wraps

import cloudinary
import cloudinary.uploader
import cloudinary.utils
import psycopg
from psycopg.rows import dict_row

from flask import Flask, jsonify, request, redirect
from flask_cors import CORS
from dotenv import load_dotenv
from PIL import Image
from werkzeug.utils import secure_filename
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

SECRET_KEY = os.getenv("CLEANTRACK_SECRET_KEY")
ADMIN_USERNAME = os.getenv("CLEANTRACK_ADMIN_USERNAME")
ADMIN_PASSWORD = os.getenv("CLEANTRACK_ADMIN_PASSWORD")
DATABASE_URL = os.getenv("DATABASE_URL")

CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME")
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY")
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET")

required_variables = {
    "CLEANTRACK_SECRET_KEY": SECRET_KEY,
    "CLEANTRACK_ADMIN_USERNAME": ADMIN_USERNAME,
    "CLEANTRACK_ADMIN_PASSWORD": ADMIN_PASSWORD,
    "DATABASE_URL": DATABASE_URL,
    "CLOUDINARY_CLOUD_NAME": CLOUDINARY_CLOUD_NAME,
    "CLOUDINARY_API_KEY": CLOUDINARY_API_KEY,
    "CLOUDINARY_API_SECRET": CLOUDINARY_API_SECRET,
}

missing_variables = [
    name for name, value in required_variables.items() if not value
]

if missing_variables:
    raise RuntimeError(
        "Missing environment variables: " + ", ".join(missing_variables)
    )

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:5174",
                "http://127.0.0.1:5174",
            ]
        },
        r"/uploads/*": {
            "origins": [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:5174",
                "http://127.0.0.1:5174",
            ]
        },
    },
)

serializer = URLSafeTimedSerializer(SECRET_KEY)

cloudinary.config(
    cloud_name=CLOUDINARY_CLOUD_NAME,
    api_key=CLOUDINARY_API_KEY,
    api_secret=CLOUDINARY_API_SECRET,
    secure=True,
)


# --------------------------------------------------
# DATABASE
# --------------------------------------------------

_db_initialized = False


def get_db():
    return psycopg.connect(
        DATABASE_URL,
        row_factory=dict_row,
        connect_timeout=10,
    )


def init_db():
    global _db_initialized

    if _db_initialized:
        return

    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS complaints (
                id BIGSERIAL PRIMARY KEY,
                complaint_id TEXT UNIQUE NOT NULL,
                location TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL,
                photo TEXT NOT NULL,
                status TEXT DEFAULT 'Pending',
                created_at TEXT,
                stamped_photo TEXT,
                latitude DOUBLE PRECISION,
                longitude DOUBLE PRECISION,
                accuracy DOUBLE PRECISION,
                address TEXT,
                captured_at TEXT
            )
        """)

    _db_initialized = True


@app.before_request
def ensure_database():
    init_db()


# --------------------------------------------------
# IMAGE VALIDATION AND CLOUDINARY
# --------------------------------------------------

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}


def valid_image(file):
    if not file or not file.filename:
        return False

    filename = secure_filename(file.filename)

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



def upload_image(file):
    file.stream.seek(0)

    result = cloudinary.uploader.upload(
        file.stream,
        resource_type="image",
        type="authenticated",
        public_id="cleantrack_" + uuid.uuid4().hex,
        overwrite=False,
        format="jpg",
    )

    return result["public_id"]



def delete_cloudinary_image(public_id):
    if public_id:
        try:
            cloudinary.uploader.destroy(
                public_id,
                resource_type="image",
                type="authenticated",
            )
        except Exception as error:
            app.logger.error("Cloudinary deletion failed: %s", error)


# --------------------------------------------------
# ADMIN AUTHENTICATION
# --------------------------------------------------

def admin_required(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")

        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Admin authentication required"}), 401

        token = auth_header.split(" ", 1)[1]

        try:
            serializer.loads(token, max_age=28800)
        except SignatureExpired:
            return jsonify({"error": "Session expired. Please log in again."}), 401
        except BadSignature:
            return jsonify({"error": "Invalid admin token"}), 401

        return func(*args, **kwargs)

    return wrapper


# --------------------------------------------------
# BASIC ROUTES
# --------------------------------------------------

@app.route("/")
def home():
    return "Welcome to CleanTrack Backend!"


@app.route("/api/health")
def health():
    return jsonify({
        "status": "success",
        "message": "CleanTrack Backend is running"
    })


# --------------------------------------------------
# CREATE COMPLAINT
# --------------------------------------------------

@app.route("/api/complaints", methods=["POST"])
def create_complaint():

    location = request.form.get("location", "").strip()
    description = request.form.get("description", "").strip()
    category = request.form.get("category", "").strip()

    photo = request.files.get("photo")
    stamped_photo = request.files.get("stamped_photo")

    if not location or not description or not category:
        return jsonify({"error": "Please fill in all required fields"}), 400

    if not valid_image(photo) or not valid_image(stamped_photo):
        return jsonify({"error": "Both valid image files are required"}), 400

    latitude = request.form.get("latitude")
    longitude = request.form.get("longitude")
    accuracy = request.form.get("accuracy")
    address = request.form.get("address")
    captured_at = request.form.get("captured_at")

    try:
        latitude = float(latitude) if latitude else None
        longitude = float(longitude) if longitude else None
        accuracy = float(accuracy) if accuracy else None
    except ValueError:
        return jsonify({"error": "Invalid GPS information"}), 400

    if latitude is not None and not -90 <= latitude <= 90:
        return jsonify({"error": "Invalid latitude"}), 400

    if longitude is not None and not -180 <= longitude <= 180:
        return jsonify({"error": "Invalid longitude"}), 400

    complaint_id = "CT-" + uuid.uuid4().hex[:8].upper()

    uploaded_photo = None
    uploaded_stamped_photo = None

    try:
        uploaded_photo = upload_image(photo)
        uploaded_stamped_photo = upload_image(stamped_photo)

        created_at = datetime.now(timezone.utc).isoformat()

        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO complaints (
                    complaint_id, location, description, category,
                    photo, status, created_at, stamped_photo,
                    latitude, longitude, accuracy, address, captured_at
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s
                )
                """,
                (
                    complaint_id,
                    location,
                    description,
                    category,
                    uploaded_photo,
                    "Pending",
                    created_at,
                    uploaded_stamped_photo,
                    latitude,
                    longitude,
                    accuracy,
                    address,
                    captured_at,
                ),
            )

        return jsonify({
            "message": "Complaint submitted successfully",
            "complaint_id": complaint_id,
            "status": "Pending",
        }), 201

    except Exception:
        delete_cloudinary_image(uploaded_photo)
        delete_cloudinary_image(uploaded_stamped_photo)

        app.logger.exception("Complaint submission failed")

        return jsonify({
            "error": "Unable to submit complaint. Please try again."
        }), 500


# --------------------------------------------------
# PUBLIC COMPLAINT TRACKING
# --------------------------------------------------

@app.route("/api/complaints/track/<complaint_id>", methods=["GET"])
def track_complaint(complaint_id):

    with get_db() as conn:
        complaint = conn.execute(
            """
            SELECT complaint_id, category, status, created_at
            FROM complaints
            WHERE complaint_id = %s
            """,
            (complaint_id,),
        ).fetchone()

    if not complaint:
        return jsonify({"error": "Complaint not found"}), 404

    return jsonify(complaint)


# --------------------------------------------------
# ADMIN LOGIN
# --------------------------------------------------

@app.route("/api/admin/login", methods=["POST"])
def admin_login():

    data = request.get_json(silent=True) or {}

    username = str(data.get("username", ""))
    password = str(data.get("password", ""))

    valid_username = hmac.compare_digest(username, ADMIN_USERNAME)
    valid_password = hmac.compare_digest(password, ADMIN_PASSWORD)

    if not valid_username or not valid_password:
        return jsonify({"error": "Invalid username or password"}), 401

    token = serializer.dumps({"admin": ADMIN_USERNAME})

    return jsonify({
        "message": "Login successful",
        "token": token,
    })


# --------------------------------------------------
# ADMIN DASHBOARD
# --------------------------------------------------

@app.route("/api/complaints", methods=["GET"])
@admin_required
def get_complaints():

    with get_db() as conn:
        complaints = conn.execute(
            "SELECT * FROM complaints ORDER BY id DESC"
        ).fetchall()

    return jsonify(complaints)


# --------------------------------------------------
# UPDATE COMPLAINT STATUS
# --------------------------------------------------

@app.route("/api/complaints/<int:complaint_id>", methods=["PATCH"])
@admin_required
def update_complaint(complaint_id):

    data = request.get_json(silent=True) or {}
    status = data.get("status")

    allowed_statuses = {"Pending", "In Progress", "Resolved"}

    if status not in allowed_statuses:
        return jsonify({"error": "Invalid complaint status"}), 400

    with get_db() as conn:
        result = conn.execute(
            """
            UPDATE complaints
            SET status = %s
            WHERE id = %s
            RETURNING id
            """,
            (status, complaint_id),
        ).fetchone()

    if not result:
        return jsonify({"error": "Complaint not found"}), 404

    return jsonify({
        "message": "Complaint status updated successfully",
        "status": status,
    })


# --------------------------------------------------
# DELETE RESOLVED COMPLAINT
# --------------------------------------------------

@app.route("/api/complaints/<int:complaint_id>", methods=["DELETE"])
@admin_required
def delete_complaint(complaint_id):

    with get_db() as conn:
        complaint = conn.execute(
            """
            SELECT id, status, photo, stamped_photo
            FROM complaints
            WHERE id = %s
            """,
            (complaint_id,),
        ).fetchone()

        if not complaint:
            return jsonify({"error": "Complaint not found"}), 404

        if complaint["status"] != "Resolved":
            return jsonify({
                "error": "Only resolved complaints can be deleted"
            }), 400

        conn.execute(
            "DELETE FROM complaints WHERE id = %s",
            (complaint_id,),
        )

    delete_cloudinary_image(complaint["photo"])
    delete_cloudinary_image(complaint["stamped_photo"])

    return jsonify({"message": "Complaint deleted successfully"})


# --------------------------------------------------
# SECURE PHOTO ACCESS
# --------------------------------------------------

@app.route("/uploads/<path:public_id>", methods=["GET"])
@admin_required
def get_uploaded_image(public_id):

    try:
        download_url = cloudinary.utils.private_download_url(
            public_id,
            "jpg",
            resource_type="image",
            type="authenticated",
            expires_at=int(
                (datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp()
            ),
            attachment=False,
        )

        return redirect(download_url)

    except Exception:
        app.logger.exception("Image retrieval failed")
        return jsonify({"error": "Unable to retrieve image"}), 404


# --------------------------------------------------
# LOCAL DEVELOPMENT
# --------------------------------------------------

if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=False)
