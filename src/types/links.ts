import type { LimitUsage, PageQuery, RenewedLimitUsage } from './common.js';

export interface Link {
  id: string;
  userId: string;
  /** The ending of the short address */
  slug: string;
  /** The whole short address, ready to share */
  shortUrl: string;
  targetUrl: string;
  title: string | null;
  enabled: boolean;
  /** Closed by Fia Li: the site it leads to is on the lists of Spamhaus. Another target opens it again */
  blocked: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A link in the list, with what happened to it while your plan keeps clicks */
export interface ListedLink extends Link {
  /** Without robots and link previews */
  totalClicks: number;
  visitors: number;
}

export interface LinkPage {
  /** What short addresses begin with, like `r.fia.li` */
  domain: string;
  items: ListedLink[];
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
  redirect: Pick<Link, 'id' | 'slug' | 'shortUrl' | 'title' | 'targetUrl' | 'blocked' | 'createdAt'>;
  /** How many days of clicks your plan keeps; -1: all of them */
  retentionDays: number;
  since: string;
  /** How many times people opened the link. Robots and link previews are counted apart */
  totalClicks: number;
  /** How many different people. Told apart by network, browser and language, without cookies, so it is close but not exact */
  visitors: number;
  /** Previews in messengers, search engines, checks of the address */
  robots: number;
  clicksByDay: Array<{ date: string } & LinkOpenings>;
  /** The site a person came from, like `https://t.co/`; null: the browser did not say */
  topReferers: Array<{ referer: string | null } & LinkOpenings>;
  topCountries: Array<{ country: string } & LinkOpenings>;
  devices: Array<{ device: 'phone' | 'tablet' | 'computer' } & LinkOpenings>;
}

export interface LinkOpenings {
  total: number;
  visitors: number;
}

export interface LinksUsage {
  links: LimitUsage;
  /** All openings of this month, robots and link previews too */
  clicks: RenewedLimitUsage;
}
