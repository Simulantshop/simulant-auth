export { auth, trustedOrigins } from "./auth";
export type { Auth, Session } from "./auth";
export { db, schema } from "./db";
export { authEvent } from "./audit-schema";
export type { AuthEvent, NewAuthEvent } from "./audit-schema";
export { onboardingProgress } from "./onboarding-schema";
export type { OnboardingProgressRow, NewOnboardingProgressRow } from "./onboarding-schema";
export { recordAuthEvent, pruneAuthEvents, pruneExpiredSessions } from "./audit";
export {
  sendOrgInvitation,
  sendMemberAdded,
  sendMagicLink,
  sendOTPCode,
  sendPasswordReset,
  sendVerificationEmail,
} from "./email";
export {
  ac,
  superadmin,
  workspace_admin,
  student_manager,
  student,
  ROLES,
} from "./permissions";
export type { Role } from "./permissions";
export { activityEvent, activityPresence } from "./activity-schema";
export type { ActivityEvent, NewActivityEvent, ActivityPresence } from "./activity-schema";
export { recordActivity, recordPresence } from "./activity";
export type { RecordActivityInput, RecordPresenceInput } from "./activity";
export { viewAs } from "./view-as-schema";
export type { ViewAsRow } from "./view-as-schema";
export { VIEW_AS_ROLES, ROLE_LABELS_DA, effectiveRole } from "./view-as-logic";
export type { ViewAsRole } from "./view-as-logic";
