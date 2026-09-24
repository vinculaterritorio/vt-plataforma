import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { GeminiRateLimiter } from './rate-limiter.service';

describe('GeminiRateLimiter', () => {
  let service: GeminiRateLimiter;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GeminiRateLimiter],
    }).compile();

    service = module.get<GeminiRateLimiter>(GeminiRateLimiter);
    service.resetForTesting();
  });

  describe('Request limiting', () => {
    it('should allow up to 15 requests per minute', () => {
      const userId = 'user-1';
      for (let i = 0; i < 15; i++) {
        expect(() => service.checkRequestLimit(userId)).not.toThrow();
      }
    });

    it('should reject request 16 within same minute', () => {
      const userId = 'user-1';
      for (let i = 0; i < 15; i++) {
        service.checkRequestLimit(userId);
      }
      expect(() => service.checkRequestLimit(userId)).toThrow(BadRequestException);
    });

    it('should isolate limits per user', () => {
      for (let i = 0; i < 15; i++) {
        service.checkRequestLimit('user-1');
      }
      expect(() => service.checkRequestLimit('user-1')).toThrow();
      // user-2 should still have quota
      expect(() => service.checkRequestLimit('user-2')).not.toThrow();
    });
  });

  describe('Token tracking', () => {
    it('should track daily tokens', () => {
      const result = service.trackTokens(100_000);
      expect(result.ok).toBe(true);
      expect(result.remaining).toBe(1_400_000);
      expect(result.warning).toBeUndefined();
    });

    it('should warn at 80% of daily limit', () => {
      service.trackTokens(1_200_000); // 80%
      const result = service.trackTokens(100_000); // 90%
      expect(result.warning).toBeDefined();
      expect(result.warning).toContain('⚠️');
    });

    it('should reject if exceeds daily limit', () => {
      service.trackTokens(1_500_000);
      expect(() => service.trackTokens(1)).toThrow(BadRequestException);
    });
  });

  describe('Status reporting', () => {
    it('should return current status', () => {
      service.checkRequestLimit('user-1');
      service.trackTokens(100_000);

      const status = service.getStatus('user-1');
      expect(status.dailyTokens).toBe(100_000);
      expect(status.dailyLimit).toBe(1_500_000);
      expect(status.userRequestCount).toBe(1);
    });

    it('should return undefined userRequestCount if not specified', () => {
      const status = service.getStatus();
      expect(status.userRequestCount).toBeUndefined();
      expect(status.dailyTokens).toBe(0);
    });
  });

  describe('Token estimation', () => {
    it('should estimate tokens from text (1 token per 4 chars)', () => {
      const text = 'a'.repeat(400);
      const estimated = service.estimateTokens(text);
      expect(estimated).toBe(100);
    });

    it('should round up fractional tokens', () => {
      const text = 'a'.repeat(5); // 5/4 = 1.25 → 2
      const estimated = service.estimateTokens(text);
      expect(estimated).toBe(2);
    });
  });
});
