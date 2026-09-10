/**
 * LoggerService — T-01, observabilidad operacional.
 * Escribe eventos en formato JSON per-line a stdout (compatible con docker logs).
 * Cero PII: no email, no JWT, no passwords, no detalles técnicos.
 */

export interface OperationalLogEntry {
  timestamp: string; // ISO 8601
  correlationId: string;
  organizationId: string | null;
  userId: string | null;
  method: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  errorMessage: string | null;
}

export class LoggerService {
  /**
   * Escribe evento operacional a stdout en formato JSON per-line.
   * docker logs {container} muestra cada línea como un evento.
   */
  logOperation(entry: OperationalLogEntry): void {
    console.log(JSON.stringify(entry));
  }
}
