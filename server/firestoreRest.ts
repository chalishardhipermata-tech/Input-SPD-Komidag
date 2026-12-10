import fs from 'node:fs';
import path from 'node:path';
import type { UserAccountRecord } from './database.ts';

interface FirebaseConfigFile {
  projectId: string;
  firestoreDatabaseId: string;
}

let cachedConfig: FirebaseConfigFile | null = null;

function getFirebaseConfig(): FirebaseConfigFile | null {
  if (cachedConfig) return cachedConfig;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<FirebaseConfigFile>;
    if (raw.projectId && raw.firestoreDatabaseId) {
      cachedConfig = {
        projectId: raw.projectId,
        firestoreDatabaseId: raw.firestoreDatabaseId,
      };
      return cachedConfig;
    }
  } catch {
    return null;
  }
  return null;
}

function getDocUrl(collectionPath: string, docId: string): string | null {
  const cfg = getFirebaseConfig();
  if (!cfg) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
}

function getCollectionUrl(collectionPath: string): string | null {
  const cfg = getFirebaseConfig();
  if (!cfg) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${collectionPath}`;
}

type FirestoreRestValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { integerValue: string };

function readStr(fields: Record<string, FirestoreRestValue> | undefined, key: string): string {
  const val = fields?.[key];
  if (val && 'stringValue' in val) return val.stringValue;
  return '';
}

function readBool(
  fields: Record<string, FirestoreRestValue> | undefined,
  key: string,
  fallback = true
): boolean {
  const val = fields?.[key];
  if (val && 'booleanValue' in val) return val.booleanValue;
  return fallback;
}

function readTimestamp(
  fields: Record<string, FirestoreRestValue> | undefined,
  key: string,
  fallback = new Date().toISOString()
): string {
  const val = fields?.[key];
  if (val && 'timestampValue' in val) return val.timestampValue;
  if (val && 'stringValue' in val) return val.stringValue;
  return fallback;
}

export async function fetchAdminCredentialFromFirestore(
  idToken: string
): Promise<{
  adminUsername: string;
  passwordSalt: string;
  passwordHash: string;
  updatedAt: string;
} | null> {
  const url = getDocUrl('system_config', 'admin_credential');
  if (!url || !idToken) return null;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    const salt = readStr(data.fields, 'passwordSalt');
    const hash = readStr(data.fields, 'passwordHash');
    if (!salt || !hash) return null;
    return {
      adminUsername: readStr(data.fields, 'adminUsername') || 'administrator',
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: readTimestamp(data.fields, 'updatedAt'),
    };
  } catch {
    return null;
  }
}

export async function saveAdminCredentialToFirestore(
  idToken: string,
  salt: string,
  hash: string,
  adminUsername = 'administrator'
): Promise<boolean> {
  const cfg = getFirebaseConfig();
  if (!cfg || !idToken) return false;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:commit`;
  const docName = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents/system_config/admin_credential`;

  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                key: { stringValue: 'admin_credential' },
                adminUsername: { stringValue: adminUsername },
                passwordSalt: { stringValue: salt },
                passwordHash: { stringValue: hash },
              },
            },
            updateTransforms: [
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchUsersFromFirestoreRest(
  idToken: string
): Promise<UserAccountRecord[]> {
  const url = getCollectionUrl('users');
  if (!url || !idToken) return [];
  try {
    const res = await fetch(`${url}?pageSize=200`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{
        name: string;
        fields?: Record<string, FirestoreRestValue>;
      }>;
    };
    const docs = data.documents || [];
    return docs.map((d) => {
      const id = readStr(d.fields, 'id') || d.name.split('/').pop() || '';
      const googleEmail = readStr(d.fields, 'googleEmail');
      const lastLogin = readStr(d.fields, 'lastLoginAt');
      return {
        id,
        username: readStr(d.fields, 'username'),
        fullName: readStr(d.fields, 'fullName'),
        bidang: readStr(d.fields, 'bidang'),
        googleEmail: googleEmail || undefined,
        passwordSalt: readStr(d.fields, 'passwordSalt'),
        passwordHash: readStr(d.fields, 'passwordHash'),
        isActive: readBool(d.fields, 'isActive', true),
        createdAt: readTimestamp(d.fields, 'createdAt'),
        updatedAt: readTimestamp(d.fields, 'updatedAt'),
        lastLoginAt: lastLogin || null,
      };
    });
  } catch {
    return [];
  }
}

export async function upsertUserToFirestoreRest(
  idToken: string,
  user: UserAccountRecord,
  isNew: boolean,
  previousGoogleEmail?: string | null
): Promise<boolean> {
  const cfg = getFirebaseConfig();
  if (!cfg || !idToken) return false;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:commit`;
  const baseDoc = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;

  const fields: Record<string, FirestoreRestValue> = {
    id: { stringValue: user.id },
    username: { stringValue: user.username },
    fullName: { stringValue: user.fullName },
    bidang: { stringValue: user.bidang },
    passwordSalt: { stringValue: user.passwordSalt },
    passwordHash: { stringValue: user.passwordHash },
    isActive: { booleanValue: Boolean(user.isActive) },
    lastLoginAt: user.lastLoginAt
      ? { stringValue: user.lastLoginAt }
      : { nullValue: null },
  };
  if (user.googleEmail) {
    fields.googleEmail = { stringValue: user.googleEmail.trim().toLowerCase() };
  }

  const transforms: Array<{ fieldPath: string; setToServerValue: string }> = [
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ];
  if (isNew) {
    transforms.push({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' });
  } else if (user.createdAt) {
    fields.createdAt = { timestampValue: user.createdAt };
  }

  const writes: Array<Record<string, unknown>> = [
    {
      update: {
        name: `${baseDoc}/users/${user.id}`,
        fields,
      },
      updateTransforms: transforms,
    },
  ];

  const prevEmail = (previousGoogleEmail || '').trim().toLowerCase();
  const nextEmail = (user.googleEmail || '').trim().toLowerCase();

  if (prevEmail && prevEmail !== nextEmail) {
    writes.push({
      delete: `${baseDoc}/google_access/${prevEmail}`,
    });
  }

  if (nextEmail && /^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9-.]+$/.test(nextEmail)) {
    writes.push({
      update: {
        name: `${baseDoc}/google_access/${nextEmail}`,
        fields: {
          email: { stringValue: nextEmail },
          userId: { stringValue: user.id },
          username: { stringValue: user.username },
          fullName: { stringValue: user.fullName },
          bidang: { stringValue: user.bidang },
          isActive: { booleanValue: Boolean(user.isActive) },
        },
      },
      updateTransforms: [
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteUserFromFirestoreRest(
  idToken: string,
  userId: string,
  googleEmail?: string | null
): Promise<boolean> {
  const cfg = getFirebaseConfig();
  if (!cfg || !idToken) return false;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:commit`;
  const baseDoc = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;

  const writes: Array<Record<string, unknown>> = [
    { delete: `${baseDoc}/users/${userId}` },
  ];
  const email = (googleEmail || '').trim().toLowerCase();
  if (email) {
    writes.push({ delete: `${baseDoc}/google_access/${email}` });
  }

  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
