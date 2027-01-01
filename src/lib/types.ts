export const KINDS = ['job', 'scholarship', 'grant', 'training', 'internship', 'fellowship'] as const
export type Kind = (typeof KINDS)[number]
export const KIND_LABEL: Record<Kind, string> = {
  job: 'Job', scholarship: 'Scholarship', grant: 'Grant', training: 'Training', internship: 'Internship', fellowship: 'Fellowship',
}
export const KIND_PLURAL: Record<Kind, string> = {
  job: 'Jobs', scholarship: 'Scholarships', grant: 'Grants', training: 'Training', internship: 'Internships', fellowship: 'Fellowships',
}

interface OpportunityDetails {
  id: string
  kind: Kind
  title: string
  provider_name: string
  country: string | null
  remote_allowed: boolean
  description: string | null
  eligibility: string | null
  official_url: string
  source_url: string
  deadline: string | null
  created_at: string
}

export interface Opportunity extends OpportunityDetails {
  status: 'under_review' | 'verified' | 'rejected' | 'expired'
  verification_notes: string | null
  verified_at: string | null
  last_checked_at: string | null
}

export interface Submission extends OpportunityDetails {
  partner_user_id: string
  review_status: 'under_review' | 'approved' | 'rejected'
  review_notes: string | null
  reviewed_at: string | null
  ai_status: 'pending' | 'checking' | 'verified' | 'needs_review' | 'rejected' | 'error'
  ai_confidence: number | null
  ai_summary: string | null
  ai_evidence: { url: string; title?: string; reason?: string }[]
  ai_checks: Record<string, boolean>
  ai_checked_at: string | null
}

export interface Institution {
  id: string
  user_id: string
  organization_name: string
  official_email: string
  country: string | null
  website_url: string | null
  registration_number: string | null
  registration_document_url: string | null
  verification_status: 'pending' | 'verified' | 'rejected'
  verification_notes: string | null
  verified_at: string | null
  created_at: string
}

export interface Plan {
  id: string
  plan_code: string
  billing_interval: 'free' | 'monthly' | 'yearly'
  name: string
  price_usd: number
  daily_ai_limit: number
  features: string[]
}

export interface MyPlan {
  plan: string
  plan_name: string
  daily_ai_limit: number
  ai_used_today: number
  ai_remaining_today: number
  expires_at: string | null
}

export interface Billing {
  rates: { updatedAt: string; perUsd: Record<'NGN' | 'USD' | 'EUR' | 'GBP', number> } | null
  paymentsReady: boolean
}
