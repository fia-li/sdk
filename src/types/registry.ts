export interface ManifestCapability {
  key: string;
  type: 'number' | 'boolean' | 'string';
  label: string;
  description?: string;
  /** For a plan that does not set it. Left out: 0, false or an empty string by `type` */
  defaultValue?: number | boolean | string;
}

export interface ServiceCapability extends ManifestCapability {
  defaultValue: number | boolean | string;
}

/** What a service serves at its manifestUrl: the limits a plan can set for it */
export interface ServiceManifest {
  slug: string;
  name: string;
  version: string;
  capabilities: ManifestCapability[];
  /** Code from the dashboard that proves the site is yours; needed to submit the service */
  owner?: string;
}

export interface Service {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  url: string;
  githubUrl: string | null;
  authorName: string;
  capabilities: ServiceCapability[];
  iconUrl: string | null;
  status: 'pending' | 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

/** What the author fills in to add a service */
export interface SubmissionInput {
  slug: string;
  name: string;
  description: string;
  url: string;
  githubUrl?: string;
  authorName: string;
  /** Where people return after sign-in: the host of `url` or its subdomain */
  redirectUris: string[];
  /** Only when the service needs the user's real address: why */
  emailReason?: string;
  /** How the reviewer can try the service */
  testNotes: string;
}

export type SubmissionStatus = 'submitted' | 'changes' | 'approved' | 'rejected' | 'withdrawn';

export interface Submission extends Omit<SubmissionInput, 'githubUrl' | 'emailReason'> {
  id: string;
  /** Always /.well-known/fia-li.json on the site */
  manifestUrl: string;
  status: SubmissionStatus;
  revision: number;
  githubUrl: string | null;
  emailReason: string | null;
  manifest: Pick<ServiceManifest, 'name' | 'version' | 'capabilities'>;
  reviewerNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  service: { id: string; status: Service['status'] } | null;
}

export interface SubmissionCheck {
  key: 'name' | 'address' | 'manifest' | 'owner' | 'signin';
  ok: boolean;
  code?: 'taken' | 'reserved' | 'not_public' | 'unreachable' | 'wrong_slug' | 'bad_fields' | 'missing_code' | 'foreign_host';
  detail?: string;
}

export interface SubmissionInspection {
  ownerCode: string;
  checks: SubmissionCheck[];
  manifest: Submission['manifest'] | null;
}

export type ServiceLimits = Record<string, number | boolean | string>;
