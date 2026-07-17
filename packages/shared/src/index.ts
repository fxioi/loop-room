/**
 * API contract types shared between server and web.
 * Card / board / loop-config schemas live here too, so both sides import
 * from a single source of truth.
 */

/** Response body of GET /api/health. */
export interface HealthStatus {
  status: 'ok'
  service: string
  timestamp: string
}
