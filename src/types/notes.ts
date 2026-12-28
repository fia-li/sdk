import type { RenewedLimitUsage } from './common.js';

export interface CreateNoteOptions {
  /** Hours an unread note lives (default: 24). A plan may allow less, see `ttlHours` of the result */
  ttlHours?: number;
}

export interface CreatedNote {
  id: string;
  /** With the key after #. It is not kept anywhere else and cannot be shown again */
  link: string;
  ttlHours: number;
  expiresAt: string;
}

export interface NotesUsage {
  /** Notes made today */
  notes: RenewedLimitUsage;
}
