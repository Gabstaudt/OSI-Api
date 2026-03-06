export type EnigmaType = 'text' | 'multiple-choice' | 'drag-order';

export interface PhaseRecord {
  layer: number;
  name: string;
  enigmaType: EnigmaType;
  instruction: string;
  options?: string[];
  correctAnswer: string | number | string[];
  hint: string;
  explanation: string;
  wrongFeedback: string;
}

export interface SessionLayerStat {
  attempts: number;
  solved: boolean;
  wrongAttempts: number;
  stars: number;
  xp: number;
}

export interface PlayerAnswerRecord {
  layer: number;
  answer: unknown;
  correct: boolean;
  at: number;
  attempt: number;
}

export interface CompetitionPlayer {
  id: string;
  name: string;
  xp: number;
  startedAt?: number;
  finishedAt?: number;
  stats: Record<number, SessionLayerStat>;
  answers: PlayerAnswerRecord[];
}

export interface CompetitionRoom {
  code: string;
  name: string;
  status: 'waiting' | 'running' | 'finished';
  createdAt: number;
  startedAt?: number;
  currentLayer: number;
  hostPlayerId: string;
  players: Record<string, CompetitionPlayer>;
}
