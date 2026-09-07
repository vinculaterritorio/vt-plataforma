/**
 * Desafíos — S-007. GET/PATCH /challenges* (openapi). Guardar no publica.
 */

import { apiClient } from "./api";

export interface Challenge {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: string;
  visibility: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeDraftInput {
  title?: string;
  objective?: string | null;
  scope?: string | null;
}

export function listChallenges(): Promise<Challenge[]> {
  return apiClient.get<Challenge[]>("/challenges");
}

export function getChallenge(id: string): Promise<Challenge> {
  return apiClient.get<Challenge>(`/challenges/${id}`);
}

export function updateChallenge(
  id: string,
  input: ChallengeDraftInput,
): Promise<Challenge> {
  return apiClient.patch<Challenge>(`/challenges/${id}`, input);
}
