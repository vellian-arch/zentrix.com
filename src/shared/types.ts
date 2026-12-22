export type UserRole = "FREELANCER" | "COMPANY" | "INDIVIDUAL_CLIENT" | "ADMIN";

export interface UserAccount {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  emailVerified?: boolean;
  status?: "ACTIVE" | "SUSPENDED";
  organizationId?: string;
  organizationName?: string;
  avatarUrl?: string;
  /** ISO timestamp when the account was registered. */
  createdAt?: string;
  /** ISO timestamp of the most recent successful sign-in. */
  lastLoginAt?: string;
  /** ISO timestamp of the most recent authenticated activity heartbeat. */
  lastSeenAt?: string;
}

export interface FreelancerSkill {
  id: string;
  name: string;
  proficiency: "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  yearsExperience: number;
  verified: boolean;
}

export interface PortfolioItem {
  id: string;
  title: string;
  summary: string;
  /** Optional public project cover image URL. */
  coverImageUrl?: string;
  role: string;
  discipline: string;
  stack: string[];
  repositoryUrl?: string;
  liveUrl?: string;
  metrics?: string;
  stars: number;
  authorName: string;
  authorHeadline: string;
  authorAvatar?: string;
  featured?: boolean;
  /** Admin-controlled public visibility; false hides the item without deleting it. */
  publiclyVisible?: boolean;
  createdAt: string;
}

export interface FreelancerProfile {
  userId: string;
  headline: string;
  bio: string;
  location: string;
  hourlyRate: number;
  currency: string;
  availability: "AVAILABLE" | "LIMITED" | "BOOKED";
  githubHandle: string;
  websiteUrl: string;
  identityVerified: boolean;
  skills: FreelancerSkill[];
  portfolio: PortfolioItem[];
}

export interface PublicFreelancerProfile {
  userId: string;
  headline: string;
  bio: string;
  location: string;
  availability: "AVAILABLE" | "LIMITED" | "BOOKED";
  githubHandle: string;
  websiteUrl: string;
  identityVerified: boolean;
  avatarUrl?: string;
  skills: FreelancerSkill[];
  portfolio: PortfolioItem[];
}

export interface CompanyReview {
  id: string;
  reviewerName: string;
  reviewerRole: string;
  rating: number;
  projectTitle: string;
  comment: string;
  createdAt: string;
  reviewerUserId?: string;
  agreementId?: string;
}

export interface CompanyOrganization {
  id: string;
  name: string;
  slug: string;
  industry: string;
  size: string;
  headquarters: string;
  website: string;
  verified: boolean;
  verificationStatus: "VERIFIED" | "PENDING" | "REVOKED";
  hiringStatus: "ACTIVELY_HIRING" | "SELECTIVE" | "PROJECT_BASED";
  summary: string;
  hiringPreferences: string[];
  preferredArrangement: "REMOTE" | "HYBRID" | "ONSITE";
  typicalBudgetRange: string;
  responseTimeHours: number;
  openRolesCount: number;
  reviews: CompanyReview[];
}

export type EmploymentType =
  | "FULL_TIME"
  | "PART_TIME"
  | "CONTRACT"
  | "FREELANCE"
  | "INTERNSHIP";

export type WorkArrangement = "REMOTE" | "HYBRID" | "ONSITE";
export type ExperienceLevel = "MID" | "SENIOR" | "STAFF";
export type JobStatus = "PUBLISHED" | "PAUSED" | "CLOSED" | "DRAFT";

export interface JobListing {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  discipline: string;
  employmentType: EmploymentType;
  workArrangement: WorkArrangement;
  experienceLevel: ExperienceLevel;
  location: string;
  minimumBudget: number;
  maximumBudget: number;
  currency: string;
  salaryPeriod: "FIXED_PROJECT" | "MONTHLY" | "HOURLY";
  status: JobStatus;
  requiredSkills: string[];
  ownerType: "COMPANY" | "INDIVIDUAL_CLIENT";
  organizationId?: string;
  organizationName?: string;
  organizationVerified?: boolean;
  clientUserId?: string;
  clientName?: string;
  deadlineDays: number;
  publishedAt: string;
  applicationsCount: number;
}

export type ApplicationStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "SHORTLISTED"
  | "INTERVIEW"
  | "ACCEPTED"
  | "REJECTED"
  | "WITHDRAWN";

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  ownerType: "COMPANY" | "INDIVIDUAL_CLIENT";
  ownerName: string;
  organizationId?: string;
  clientUserId?: string;
  freelancerId: string;
  freelancerName: string;
  freelancerEmail: string;
  freelancerHeadline: string;
  proposedRate: number;
  /** Private freelancer's requested payout for new applications. */
  freelancerPayoutQuote?: number;
  currency: string;
  estimatedDays: number;
  coverNote: string;
  status: ApplicationStatus;
  submittedAt: string;
  updatedAt: string;
}

export type InstallmentStage = "UPFRONT_40" | "COMPLETION_60";
export type InstallmentStatus = "PENDING" | "PAID" | "HELD" | "RELEASED" | "REFUNDED";
export type PaymentProvider = "PAYPAL" | "PAYONEER";

export interface Installment {
  id: string;
  stage: InstallmentStage;
  percentage: number;
  amount: number;
  processingFee: number;
  currency: string;
  status: InstallmentStatus;
  provider?: PaymentProvider;
  transactionRef?: string;
  paidAt: string | null;
  releasedAt: string | null;
}

export interface DeliverySubmission {
  id: string;
  version: number;
  message: string;
  artifactUrl: string;
  status: "SUBMITTED" | "APPROVED" | "REVISION_REQUESTED";
  reviewNotes: string | null;
  submittedBy: string;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface ProjectAgreement {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  ownerType: "COMPANY" | "INDIVIDUAL_CLIENT";
  ownerName: string;
  organizationId?: string;
  clientUserId?: string;
  freelancerId: string;
  freelancerName: string;
  totalAmount: number;
  currency: string;
  platformCommissionPercentage: number;
  freelancerPercentage: number;
  platformCommissionAmount: number;
  freelancerGrossAmount: number;
  reconciledFeeTotal: number;
  freelancerNetPayout: number;
  upfrontAmount: number;
  completionAmount: number;
  status: "PENDING_CONFIRMATION" | "ACTIVE" | "DISPUTED" | "REFUNDED" | "COMPLETED";
  clientConfirmedAt: string | null;
  freelancerConfirmedAt: string | null;
  agreedDeadline: string;
  deliveryStatus: "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED";
  submissions: DeliverySubmission[];
  installments: Installment[];
  payoutStatus: "NOT_READY" | "HELD_NO_DESTINATION" | "FAILED" | "PENDING" | "DISPATCHED";
  payoutReference?: string | null;
  payoutAttemptReference?: string | null;
  payoutAttempt?: number;
  payoutDispatchedAt: string | null;
  payoutDestinationLabel: string | null;
}

export interface PayoutAccount {
  id: string;
  userId: string;
  provider: "PAYONEER";
  status: "ENABLED" | "PENDING";
  recipientLabel: string;
  country: string;
  currency: string;
  payoutsEnabled: boolean;
  connectedAt: string;
  payoneerPayeeId?: string;
  payoneerEmail?: string;
}

export interface DisputeMessage {
  id: string;
  senderName: string;
  senderRole: UserRole;
  message: string;
  evidenceUrl?: string;
  createdAt: string;
}

export interface PaymentDispute {
  id: string;
  agreementId: string;
  jobTitle: string;
  openedByName: string;
  openedByRole: UserRole;
  reason: string;
  requestedAction: "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT";
  amountInDispute: number;
  currency: string;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED_RELEASE" | "RESOLVED_REFUND" | "REJECTED";
  resolutionNotes: string | null;
  messages: DisputeMessage[];
  createdAt: string;
  resolvedAt: string | null;
}

export interface WebhookEvent {
  id: string;
  provider: PaymentProvider;
  eventType: string;
  agreementId: string;
  referenceId: string;
  amount: number;
  currency: string;
  status: "PROCESSED" | "RETRY_QUEUED";
  providerEventId?: string;
  receivedAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: "PAYMENT" | "AGREEMENT" | "DELIVERY" | "DISPUTE" | "SYSTEM";
  read: boolean;
  createdAt: string;
  recipientUserIds?: string[];
  readByUserIds?: string[];
}

export interface HackathonJudgingCriterion {
  id: string;
  label: string;
  weightPercentage: number;
}

export interface HackathonSubmissionEntry {
  id: string;
  teamName: string;
  participantUserId?: string;
  participantName: string;
  trackChoice: string;
  repoUrl: string;
  submittedAt: string;
  criteriaScores?: Record<string, number>;
  totalScore?: number;
  placement?: 1 | 2 | 3;
  prizePercentage?: number;
  grossPrizeShare?: number;
  netWinnerPayout?: number;
  payoutStatus?: "PENDING" | "HELD_NO_DESTINATION" | "DISPATCHED" | "FAILED";
  payoutReference?: string;
  payoutAttemptReference?: string;
  payoutDestinationLabel?: string;
  paidAt?: string | null;
}

export interface HackathonEvent {
  id: string;
  title: string;
  organizer: string;
  sponsorOrganizationId?: string;
  sponsorUserId?: string;
  track: string;
  status: "ACTIVE" | "UPCOMING" | "COMPLETED";
  prizePool: number;
  currency: string;
  format: "REMOTE" | "HYBRID";
  startDate: string;
  endDate: string;
  summary: string;
  deliverableRequirements: string[];
  participantsCount: number;
  sponsorEscrowStatus:
    | "UNFUNDED"
    | "FUNDED_TO_ZENTRIX"
    | "JUDGED"
    | "PAYOUT_HELD"
    | "WINNERS_PAID";
  sponsorFundingProvider?: PaymentProvider;
  sponsorTransactionRef?: string;
  sponsorFundedAt?: string | null;
  platformCommissionPercentage: number;
  platformCommissionAmount: number;
  netWinnerPool: number;
  reconciledProcessingFee: number;
  judgingCriteria: HackathonJudgingCriterion[];
  entries: HackathonSubmissionEntry[];
  judgedAt?: string | null;
  winnersPaidAt?: string | null;
  registeredByCurrentUser?: {
    teamName: string;
    trackChoice: string;
    submittedRepoUrl?: string;
    registeredAt: string;
  } | null;
  registrations?: Record<
    string,
    {
      teamName: string;
      trackChoice: string;
      submittedRepoUrl?: string;
      registeredAt: string;
    }
  >;
}

export interface PlatformSettings {
  automaticPayoutsEnabled: boolean;
  paypalMode: "SANDBOX" | "LIVE";
  payoneerMode: "SANDBOX" | "LIVE";
  platformCommissionRate: number;
}

export interface PaymentGatewayStatus {
  paypalConfigured: boolean;
  paypalWebhookConfigured: boolean;
  paypalEnvironment: "sandbox" | "live";
  payoneerConfigured: boolean;
  payoneerWebhookConfigured: boolean;
  payoneerEnvironment: "sandbox" | "live";
}

export interface StoreState {
  users: UserAccount[];
  currentUserId: string;
  platformSettings: PlatformSettings;
  freelancerProfile: FreelancerProfile;
  freelancerProfiles?: Record<string, FreelancerProfile>;
  publicPortfolio?: PortfolioItem[];
  publicFreelancerProfiles?: Record<string, PublicFreelancerProfile>;
  companies: CompanyOrganization[];
  jobs: JobListing[];
  bookmarks: string[];
  bookmarksByUser?: Record<string, string[]>;
  applications: JobApplication[];
  agreements: ProjectAgreement[];
  payoutAccounts: PayoutAccount[];
  disputes: PaymentDispute[];
  webhookEvents: WebhookEvent[];
  notifications: NotificationItem[];
  hackathons: HackathonEvent[];
  publicEscrowVolume?: number;
  gatewayStatus?: PaymentGatewayStatus;
}

