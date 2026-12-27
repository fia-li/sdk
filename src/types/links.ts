import type { PageQuery } from './common.js';

export interface Link {
  id: string;
  userId: string;
  /** The ending: r.fia.li/<slug> */
  slug: string;
  targetUrl: string;
  title: string | null;
  enabled: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LinkPage {
  items: Link[];
  total: number;
  page: number;
  limit: number;
}

export type ListLinksQuery = PageQuery;

export interface CreateLinkInput {
  targetUrl: string;
  /** Your own ending, when your plan has it */
  slug?: string;
  title?: string;
  /** ISO 8601 time after which the link stops working */
  expiresAt?: string;
}

export interface UpdateLinkInput {
  targetUrl?: string;
  title?: string | null;
  enabled?: boolean;
  expiresAt?: string | null;
}

export interface LinkAnalytics {
  redirect: Pick<Link, 'id' | 'slug' | 'title' | 'targetUrl' | 'createdAt'>;
  /** How many days of clicks your plan keeps; -1: all of them */
  retentionDays: number;
  since: string;
  totalClicks: number;
  clicksByDay: Array<{ date: string; total: number }>;
  /** null: the browser did not say */
  topReferers: Array<{ referer: string | null; total: number }>;
  topCountries: Array<{ country: string; total: number }>;
}
