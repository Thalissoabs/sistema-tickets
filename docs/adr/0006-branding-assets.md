# ADR 0006 — Branding assets on a local volume

- Status: accepted
- Date: 2026-11-26

## Context

The company name and logo must be editable by an admin without a redeploy. A
logo is a small, public image (PNG/JPEG/WebP, at most 2 MB), not a ticket
attachment. The deployment target is a single host with Docker Compose.

## Decision

Store the logo file in a writable directory (`UPLOAD_DIR`, `/app/uploads` in
Docker) backed by the `uploads_data` volume. Keep only the generated file name,
MIME type and timestamp in the singleton `app_settings` row. The API validates
magic bytes (not the client Content-Type), rejects SVG, limits size and serves
the file publicly with `nosniff` and a versioned URL.

## Consequences

- Logo changes do not touch the database blobs or require an image rebuild.
- Backups must include both PostgreSQL and the uploads volume; the deploy
  checklist covers this.
- Multiple API replicas require shared storage (NFS/S3) or the logo will differ
  between instances. The current single-host deployment is explicitly supported.
- Removing/replacing a logo unlinks the old file; a failed unlink leaves an
  orphan but never breaks serving.
- Public access is intentional: the login page needs the logo before a session
  exists.
