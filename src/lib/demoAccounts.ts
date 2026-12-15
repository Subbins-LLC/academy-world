// Seeded demo accounts for the one-click "Demo, enter as:" buttons (SPEC section 8).
// These are public demo logins for made-up people, not secrets. Shared by the app and the seed script.
export const DEMO_PASSWORD = 'academy-world-demo'

export const DEMO_ACCOUNTS = {
  student: { email: 'demo-student@sunshine.demo', label: 'demoStudent' },
  parent: { email: 'demo-parent@sunshine.demo', label: 'demoParent' },
  owner: { email: 'demo-owner@sunshine.demo', label: 'demoOwner' },
  teacher: { email: 'demo-teacher@sunshine.demo', label: 'demoTeacher' },
} as const

export type DemoRole = keyof typeof DEMO_ACCOUNTS
