// Business details used on the Privacy Policy and Terms of Use pages. FILL THESE IN BEFORE LAUNCH
// (and have a lawyer review both pages). Anything still in [square brackets] shows as a placeholder.
export const LEGAL = {
  /** Registered business name, e.g. "Elite Spaces Private Limited" or "[Your name] trading as Elite Spaces". */
  businessName: '[Legal business name]',
  /** Registered address. */
  address: '[Registered address, Pune, Maharashtra, India]',
  /** Contact email for privacy questions and requests. */
  privacyEmail: '[privacy@yourdomain]',
  /** Grievance Officer (required under India's DPDP Act and IT Rules): name and email. */
  grievanceOfficer: '[Name of Grievance Officer]',
  grievanceEmail: '[grievance@yourdomain]',
  /** Date these versions take effect. */
  lastUpdated: '[DD Month 2026]',
} as const;

/** True while any detail above is still a placeholder (the pages then show a "draft" notice). */
export const LEGAL_IS_DRAFT = Object.values(LEGAL).some((v) => v.startsWith('['));
