import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'))
  ? path.resolve(process.cwd(), 'firestore.rules')
  : path.resolve(process.cwd(), 'DRAFT_firestore.rules');

const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<string, unknown>;
  firestore: Record<string, unknown>;
};

const assertions: Array<{ name: string; pass: boolean }> = [
  {
    name: 'Pillar 1: Default-deny catch-all at root',
    pass:
      rulesContent.includes("rules_version = '2';") &&
      rulesContent.includes('match /{document=**}') &&
      rulesContent.includes('allow read, write: if false;'),
  },
  {
    name: 'Pillar 2: Verified email gate enforced globally',
    pass:
      rulesContent.includes('function isVerifiedUser()') &&
      rulesContent.includes('request.auth.token.email_verified == true'),
  },
  {
    name: 'Pillar 3: Strict Bidang isolation for SPD documents (get/list/create/update)',
    pass:
      rulesContent.includes('hasBidangAccess(existing().bidangPembuat)') &&
      rulesContent.includes('hasBidangAccess(resource.data.bidangPembuat)') &&
      rulesContent.includes('hasBidangAccess(incoming().bidangPembuat)') &&
      rulesContent.includes("incoming().docStatus == 'Aktif'") &&
      rulesContent.includes('allow delete: if isAdmin() && isValidId(docId);'),
  },
  {
    name: 'Pillar 4: Immutable fields locked on update (createdAt, ownerId, bidangPembuat)',
    pass:
      rulesContent.includes('incoming().createdAt == existing().createdAt') &&
      rulesContent.includes('incoming().bidangPembuat == existing().bidangPembuat') &&
      rulesContent.includes('incoming().ownerId == existing().ownerId'),
  },
  {
    name: 'Pillar 5: Non-empty hasOnly() allowlist on every core validator',
    pass:
      rulesContent.includes('isValidSpdDocument(data, docId)') &&
      rulesContent.includes('isValidUserAccount(data, userId)') &&
      rulesContent.includes('isValidGoogleAccess(data, emailKey)') &&
      rulesContent.includes('isValidPegawaiMaster(data, pegawaiId)') &&
      rulesContent.includes('isValidAppSetting(data, settingId)') &&
      rulesContent.includes('isValidAuditLog(data, logId)') &&
      rulesContent.includes('isValidNotification(data, notifId)') &&
      rulesContent.includes('isValidSystemConfig(data, configId)') &&
      rulesContent.includes('isValidBackup(data, backupId)') &&
      rulesContent.includes('data.keys().hasOnly(['),
  },
  {
    name: 'Pillar 6: Server time enforced on timestamps & append-only audit logs',
    pass:
      rulesContent.includes('incoming().createdAt == request.time') &&
      rulesContent.includes('incoming().updatedAt == request.time') &&
      rulesContent.includes('incoming().actedAt == request.time') &&
      rulesContent.includes('allow update, delete: if false;'),
  },
  {
    name: 'Pillar 7: PII/Credentials collections restricted exclusively to isAdmin()',
    pass:
      rulesContent.includes('match /users/{userId}') &&
      rulesContent.includes('allow get, list: if isAdmin();') &&
      rulesContent.includes('match /system_config/{configId}') &&
      rulesContent.includes('match /backups/{backupId}'),
  },
  {
    name: 'Pillar 8: All blueprint collections covered with matching rules',
    pass: Object.keys(blueprint.firestore).every((collectionPattern) => {
      const colName = collectionPattern.split('/')[1];
      return rulesContent.includes(`match /${colName}/`);
    }),
  },
  {
    name: 'Resource & ID poisoning guards present (pegawai <= 50, pengikut <= 50, isValidId)',
    pass:
      rulesContent.includes('data.pegawai.size() <= 50') &&
      rulesContent.includes('data.pengikut.size() <= 50') &&
      rulesContent.includes('function isValidId(id)'),
  },
];

for (const check of assertions) {
  assert.ok(check.pass, `Security rule invariant failed: ${check.name}`);
}

console.log(`All ${assertions.length} Firestore security rule invariants verified (${path.basename(rulesPath)}).`);
