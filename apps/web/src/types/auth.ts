export type Role = 'USER' | 'STAFF' | 'ADMIN';

export type CredentialType = 'QRCODE' | 'RFID' | 'NFC';

export interface Rank {
  id: string;
  code: string;
  name: string;
  order: number;
  promotionThreshold: number;
  examRequired: boolean;
  examHp: number;
  examTurnLimit: number;
}

export interface Credential {
  id: string;
  adventurerId: string;
  type: CredentialType;
  value: string;
  enabled: boolean;
  createdAt: string;
}

export interface AdventurerProfile {
  id: string;
  userId: string;
  displayName: string;
  merit?: number;
  currentRankId: string;
  currentRank?: Rank;
  credentials?: Credential[];
  createdAt?: string;
  updatedAt?: string;
  user?: {
    id: string;
    username: string;
    role: Role;
    createdAt?: string;
  };
}


export interface User {
  id: string;
  username: string;
  role: Role;
  isGuildManager?: boolean;
  adventurerProfile?: AdventurerProfile;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}
