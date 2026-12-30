

export interface AnnouncementConfig {
  enabled: boolean;
  /** In English */
  text: string;
  /** The same in Russian; empty when there is no Russian text */
  textRu: string;
  type: 'info' | 'warning' | 'error';
}

export interface LandingStats {
  totalReceived: number;
  totalForwarded: number;
  totalBlocked: number;
  totalMasks: number;
  totalFilters: number;
}
