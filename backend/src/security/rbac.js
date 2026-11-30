/**
 * Role-Based Access Control (SRS 3.3.6, 5.3.1, 5.5.1; SDD module C2).
 *
 * One explicit permission matrix, least privilege, deny by default.
 * The matrix is enforced in two places:
 *   1. API middleware `can(permission)` on every route.
 *   2. PostgreSQL RLS policies (supabase/migrations/*_rls.sql), which also
 *      enforce ownership and doctor scope at row level.
 * Administrators and moderators deliberately have NO permission on patient
 * health data (SRS 5.5.1 "Administrator/Moderator Restriction").
 */
const P = 'PATIENT';
const D = 'DOCTOR';
const A = 'ADMINISTRATOR';
const M = 'MODERATOR';

const MATRIX = {
  // own account
  'account:self': [P, D, A, M],
  'security:self': [P, D, A, M],
  'notifications:self': [P, D, A, M],
  // environmental data (public information)
  'aqi:read': [P, D, A, M],
  // patient-owned health data
  'profile:own': [P],
  'consent:own': [P],
  'locations:own': [P],
  'monitoring:own': [P],
  'journal:own': [P],
  'story:own': [P],
  'assistant:use': [P],
  'planner:own': [P],
  'routes:use': [P],
  'privacy:own': [P],
  'links:patient': [P],
  'reports:patient': [P],
  // community
  'community:participate': [P, D],
  'community:read': [P, D, A, M],
  'moderation:act': [M, A],
  // doctors (verified status checked separately)
  'doctor:apply': [D],
  'doctor:clinical': [D],
  'clinic:manage': [D],
  'clinic:read': [P, D, A, M],
  // administration
  'admin:users': [A],
  'admin:verify-doctors': [A],
  'admin:audit': [A],
  'admin:security-events': [A],
  'admin:notices': [A],
};

function allowed(role, permission) {
  const roles = MATRIX[permission];
  return !!roles && roles.includes(role);
}

/** Roles that must have MFA enabled before using privileged features (SDD 5.5.7). */
const MFA_REQUIRED_ROLES = new Set([D, A, M]);

module.exports = { MATRIX, allowed, MFA_REQUIRED_ROLES, ROLES: { P, D, A, M } };
