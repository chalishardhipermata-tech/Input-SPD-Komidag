# Security Specification — Administrasi SPD Komidag TGX (Cloud Firestore)

## 1. Data Invariants
1. **Master Auth & Verified Email Gate**: No unauthenticated or unverified email caller can read or write any collection.
2. **Bidang Isolation**: A verified Bidang user (`/google_access/{email}`) can only read, list, create, and update `/spd_documents` where `bidangPembuat` equals their assigned active `bidang`. Cross-bidang reads, list scraping, creates, or edits are denied.
3. **Immutable Document Lifecycle by Non-Admins**: Bidang users cannot create `'Tidak Aktif'` documents, cannot edit documents already marked `'Tidak Aktif'`, cannot delete any SPD document, and cannot mutate `docStatus` directly (only Admin can approve/reject/change `docStatus` or delete).
4. **Credential & PII Isolation**: `/users` (which stores user records and password hashes) and `/system_config` (which stores hashed Admin credentials) and `/backups` are readable/writable strictly by verified Admins (`isAdmin()`).
5. **Audit Integrity**: `/audit_logs` are append-only (`allow update, delete: if false`) and timestamps (`createdAt`, `updatedAt`, `actedAt`) must equal `request.time`.
6. **Strict Schema & Size Guards**: Every document ID matches `isValidId()`, every string enforces `.size()` limits, arrays (`pegawai`, `pengikut`) are capped at `<= 50`, and no ghost fields are allowed (`keys().hasOnly(...)`).

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated List Scrape**: Unauthenticated client requests `getDocs(collection(db, 'spd_documents'))` -> DENIED.
2. **Unverified Admin Email Spoof**: Token with `email: 'chalishardhipermata@gmail.com'` and `email_verified: false` attempts read/write on `/users` -> DENIED.
3. **Cross-Bidang Read/List**: `Bidang Perdagangan` user queries `spd_documents` with `bidangPembuat == 'Sekretariat'` or no filter -> DENIED.
4. **Cross-Bidang Create Forgery**: `Bidang Perdagangan` user tries to create an SPD document with `bidangPembuat: 'Sekretariat'` -> DENIED.
5. **Direct Non-Admin Status Bypass**: Bidang user tries to update their SPD document setting `docStatus: 'Tidak Aktif'` directly -> DENIED.
6. **Inactive Document Mutation by User**: Bidang user tries to update fields of an SPD document whose `docStatus == 'Tidak Aktif'` -> DENIED.
7. **Non-Admin Document Deletion**: Bidang user calls `deleteDoc` on `/spd_documents/{docId}` -> DENIED.
8. **Shadow / Ghost Field Injection**: Client sends an extra undocumented field `isAdminOverride: true` inside `/spd_documents/{docId}` or `/users/{userId}` -> DENIED.
9. **Privilege Escalation on `/admins` or `/google_access`**: Non-admin signed-in user attempts to write `/admins/{uid}` or `/google_access/{email}` -> DENIED.
10. **PII / Hash Exposure**: Non-admin user attempts `get` or `list` on `/users` or `/system_config` or another user's `/google_access/{otherEmail}` -> DENIED.
11. **Temporal Forgery**: Client attempts to supply a forged future/past `createdAt` or `updatedAt` instead of `request.time` -> DENIED.
12. **Resource / ID Poisoning**: Client uses a 1.5KB junk ID or oversized array (`pegawai.size() > 50`) or modifies immutable `createdAt`/`ownerId` -> DENIED.
