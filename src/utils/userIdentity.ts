export interface UserIdentity {
  userId: string;
  userName: string;
}

let memoryFallbackUserId: string | null = null;
let memoryFallbackUserName = 'Staf Komidag';

export function getUserIdentity(): UserIdentity {
  if (!memoryFallbackUserId) {
    memoryFallbackUserId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `usr-${crypto.randomUUID()}`
        : `usr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  return {
    userId: memoryFallbackUserId,
    userName: memoryFallbackUserName,
  };
}

export function saveUserName(name: string): string {
  const clean = name.trim() || 'Staf Komidag';
  memoryFallbackUserName = clean;
  return clean;
}
