import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type { CreateLinkInput, Link, LinkAnalytics, LinkPage, LinksUsage, ListLinksQuery, UpdateLinkInput } from '../types/index.js';

export class LinksModule {
  constructor(private readonly http: HttpClient) {}

  /** My short links, newest first */
  async list(query?: ListLinksQuery): Promise<LinkPage> {
    return this.http.get<LinkPage>(this.path, { ...query });
  }

  async get(id: string): Promise<Link> {
    return this.http.get<Link>(this.one(id));
  }

  /** Without a slug a random ending is chosen */
  async create(input: CreateLinkInput): Promise<Link> {
    return this.http.post<Link>(this.path, input);
  }

  /** The slug stays: what you have shared keeps working */
  async update(id: string, input: UpdateLinkInput): Promise<Link> {
    return this.http.patch<Link>(this.one(id), input);
  }

  async delete(id: string): Promise<void> {
    await this.http.delete<void>(this.one(id));
  }

  /** Clicks by day, sites people came from and countries */
  async analytics(id: string): Promise<LinkAnalytics> {
    return this.http.get<LinkAnalytics>(`${this.one(id)}/analytics`);
  }

  /** How many links you have and how many clicks this month, beside the limits of your plan */
  async getUsage(): Promise<LinksUsage> {
    return this.http.get<LinksUsage>(`${this.path}/usage`);
  }

  private get path(): string {
    return `${this.http.siteUrl}/api/redirects`;
  }

  private one(id: string): string {
    return `${this.path}/${segment(id)}`;
  }
}
