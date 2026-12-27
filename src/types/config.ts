

export interface AnnouncementConfig {
  enabled: boolean;
  text: string;
  type: 'info' | 'warning' | 'error';
}

export interface LandingStats {
  totalReceived: number;
  totalForwarded: number;
  totalBlocked: number;
  totalMasks: number;
  totalFilters: number;
}
