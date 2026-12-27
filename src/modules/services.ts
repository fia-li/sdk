import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type { Service, ListResponse, Submission, SubmissionInput, SubmissionInspection } from '../types/index.js';

export class ServicesModule {
  constructor(private readonly http: HttpClient) {}

  /** List active services (no auth required) */
  async list(): Promise<ListResponse<Service>> {
    return this.http.get<ListResponse<Service>>('/registry/services');
  }

  /** Get service by slug (no auth required) */
  async get(slug: string): Promise<Service> {
    return this.http.get<Service>(`/registry/services/${segment(slug)}`);
  }

  /** Services I have submitted */
  async submissions(): Promise<{ items: Submission[] }> {
    return this.http.get<{ items: Submission[] }>('/registry/submissions');
  }

  /** Code to put into the `owner` field of the manifest */
  async ownerCode(slug: string): Promise<{ ownerCode: string }> {
    return this.http.get<{ ownerCode: string }>(`/registry/submissions/owner-code/${segment(slug)}`);
  }

  /** Run the automatic checks without sending anything */
  async check(input: SubmissionInput): Promise<SubmissionInspection> {
    return this.http.post<SubmissionInspection>('/registry/submissions/check', input);
  }

  /** Send a service for review; with the slug of your live service it is an update */
  async submit(input: SubmissionInput): Promise<Submission> {
    return this.http.post<Submission>('/registry/submissions', input);
  }

  /** Edit an open submission and send it again */
  async resubmit(id: string, input: SubmissionInput): Promise<Submission> {
    return this.http.patch<Submission>(`/registry/submissions/${segment(id)}`, input);
  }

  async withdraw(id: string): Promise<Submission> {
    return this.http.post<Submission>(`/registry/submissions/${segment(id)}/withdraw`);
  }
}
