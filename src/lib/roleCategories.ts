export const ROLE_CATEGORIES = [
  'Marketing',
  'Sales',
  'Productivity',
  'Finance',
  'Operations',
  'Other',
] as const;

export type RoleCategory = (typeof ROLE_CATEGORIES)[number];
