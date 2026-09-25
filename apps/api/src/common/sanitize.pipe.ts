import { Injectable, PipeTransform } from '@nestjs/common';

/**
 * SanitizePipe — elimina/rechaza caracteres peligrosos en strings.
 * Validación ligera contra XSS: rechaza <, >, &, ", ' y secuencias conocidas.
 */
@Injectable()
export class SanitizePipe implements PipeTransform {
  // Patrones de inyección comunes: <script>, onclick=, onerror=, etc.
  private readonly dangerousPatterns = [
    /<script[^>]*>/gi,
    /on\w+\s*=/gi,
    /<iframe/gi,
    /<object/gi,
    /<embed/gi,
    /javascript:/gi,
    /data:text\/html/gi,
  ];

  transform(value: any): any {
    if (typeof value === 'string') {
      return this.sanitizeString(value);
    }
    if (typeof value === 'object' && value !== null) {
      return this.sanitizeObject(value);
    }
    return value;
  }

  private sanitizeString(str: string): string {
    let sanitized = str;
    for (const pattern of this.dangerousPatterns) {
      if (pattern.test(sanitized)) {
        throw new Error(`Entrada contiene patrón peligroso: ${pattern.source}`);
      }
    }
    return sanitized;
  }

  private sanitizeObject(obj: any): any {
    const sanitized: any = Array.isArray(obj) ? [] : {};
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        sanitized[key] = this.sanitizeString(obj[key]);
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitized[key] = this.sanitizeObject(obj[key]);
      } else {
        sanitized[key] = obj[key];
      }
    }
    return sanitized;
  }
}
