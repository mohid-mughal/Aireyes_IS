// Baseline deploy patch: API base URL from build env (no other changes)
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
