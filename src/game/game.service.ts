import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { phases } from './phases.data';
import {
  CompetitionPlayer,
  CompetitionRoom,
  PhaseRecord,
  SessionLayerStat,
} from './game.types';

interface SessionRecord {
  id: string;
  playerName?: string;
  startedAt: number;
  xp: number;
  correctAttempts: number;
  wrongAttempts: number;
  layerStats: Record<number, SessionLayerStat>;
}

const starsFromAttempts = (attempts: number) => {
  if (attempts <= 1) return 3;
  if (attempts <= 3) return 2;
  return 1;
};

const buildEmptyLayerStats = () =>
  phases.reduce<Record<number, SessionLayerStat>>((acc, phase) => {
    acc[phase.layer] = {
      attempts: 0,
      solved: false,
      wrongAttempts: 0,
      stars: 0,
      xp: 0,
    };
    return acc;
  }, {});

@Injectable()
export class GameService {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly rooms = new Map<string, CompetitionRoom>();

  getPhases() {
    return phases.map((phase) => this.toPublicPhase(phase));
  }

  getPhase(layer: number) {
    return this.toPublicPhase(this.findPhase(layer));
  }

  validateLayerAnswer(layer: number, answer: unknown) {
    const phase = this.findPhase(layer);
    const correct = this.isAnswerCorrect(phase, answer);
    return {
      layer,
      correct,
      feedback: correct
        ? `Correto. ${phase.explanation}`
        : `Incorreto. ${phase.wrongFeedback}`,
      hint: correct ? undefined : phase.hint,
      explanation: phase.explanation,
    };
  }

  startSession(playerName?: string) {
    const id = randomUUID();
    const session: SessionRecord = {
      id,
      playerName,
      startedAt: Date.now(),
      xp: 0,
      correctAttempts: 0,
      wrongAttempts: 0,
      layerStats: buildEmptyLayerStats(),
    };

    this.sessions.set(id, session);
    return {
      sessionId: id,
      playerName: playerName ?? null,
      startedAt: session.startedAt,
    };
  }

  getSession(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new NotFoundException(`Session ${sessionId} not found`);
    return this.withSessionStats(session);
  }

  submitLayerAnswer(sessionId: string, layer: number, answer: unknown) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new NotFoundException(`Session ${sessionId} not found`);

    const phase = this.findPhase(layer);
    const stat = session.layerStats[layer];
    const correct = this.isAnswerCorrect(phase, answer);
    stat.attempts += 1;

    if (!correct) {
      stat.wrongAttempts += 1;
      session.wrongAttempts += 1;
      return {
        sessionId,
        layer,
        correct: false,
        feedback: `Incorreto. ${phase.wrongFeedback}`,
        hint: phase.hint,
        stats: this.withSessionStats(session),
      };
    }

    session.correctAttempts += 1;
    if (!stat.solved) {
      stat.solved = true;
      stat.stars = starsFromAttempts(stat.attempts);
      stat.xp = stat.stars * 100;
      session.xp += stat.xp;
    }

    return {
      sessionId,
      layer,
      correct: true,
      feedback: `Correto. ${phase.explanation}`,
      stars: stat.stars,
      xpEarned: stat.xp,
      stats: this.withSessionStats(session),
    };
  }

  createCompetitionRoom(name: string, hostName: string) {
    const trimmedHost = (hostName || '').trim();
    if (!trimmedHost) {
      throw new BadRequestException('Host name is required.');
    }

    const code = this.generateRoomCode();
    const hostPlayer = this.createPlayer(trimmedHost);

    const room: CompetitionRoom = {
      code,
      name: name || 'Sala OSI',
      status: 'waiting',
      createdAt: Date.now(),
      currentLayer: 1,
      hostPlayerId: hostPlayer.id,
      players: {
        [hostPlayer.id]: hostPlayer,
      },
    };

    this.rooms.set(code, room);
    return {
      room: this.publicRoom(room),
      playerId: hostPlayer.id,
    };
  }

  joinCompetitionRoom(code: string, playerName: string) {
    const room = this.findRoom(code);
    if (room.status !== 'waiting') {
      throw new BadRequestException('Room already started.');
    }

    const trimmedName = (playerName || '').trim();
    if (!trimmedName) {
      throw new BadRequestException('Player name is required.');
    }

    const player = this.createPlayer(trimmedName);
    room.players[player.id] = player;

    return {
      room: this.publicRoom(room),
      playerId: player.id,
    };
  }

  listCompetitionRooms() {
    return [...this.rooms.values()].map((room) => this.publicRoom(room));
  }

  getCompetitionRoom(code: string) {
    return this.publicRoom(this.findRoom(code));
  }

  getCompetitionQuestion(code: string) {
    const room = this.findRoom(code);
    const phase = this.findPhase(room.currentLayer);
    return {
      roomCode: room.code,
      status: room.status,
      currentLayer: room.currentLayer,
      question: this.toPublicPhase(phase),
    };
  }

  startCompetitionRoom(code: string, playerId: string) {
    const room = this.findRoom(code);
    if (room.hostPlayerId !== playerId) {
      throw new BadRequestException('Only host can start the room.');
    }
    if (Object.keys(room.players).length < 1) {
      throw new BadRequestException('At least one player is required.');
    }

    room.status = 'running';
    room.startedAt = Date.now();
    room.currentLayer = 1;
    Object.values(room.players).forEach((player) => {
      player.startedAt = room.startedAt;
      player.finishedAt = undefined;
    });
    return this.publicRoom(room);
  }

  submitPlayerAnswer(
    roomCode: string,
    playerId: string,
    layer: number,
    answer: unknown,
  ) {
    const room = this.findRoom(roomCode);
    if (room.status !== 'running') {
      throw new BadRequestException('Match is not running.');
    }

    const player = room.players[playerId];
    if (!player) throw new NotFoundException(`Player ${playerId} not found`);
    const expectedLayer = this.nextLayerForPlayer(player);

    if (expectedLayer > phases.length) {
      return {
        room: this.publicRoom(room),
        result: {
          playerId,
          layer,
          correct: true,
          feedback: 'Voce ja concluiu todas as camadas.',
          stars: 0,
          xpEarned: 0,
        },
      };
    }
    if (layer !== expectedLayer) {
      throw new BadRequestException(`Sua camada atual e ${expectedLayer}.`);
    }

    const phase = this.findPhase(layer);
    const stat = player.stats[layer];

    if (stat.solved) {
      return {
        room: this.publicRoom(room),
        result: {
          playerId,
          layer,
          correct: true,
          feedback: 'Voce ja resolveu esta rodada.',
          stars: stat.stars,
          xpEarned: 0,
        },
      };
    }

    const correct = this.isAnswerCorrect(phase, answer);
    stat.attempts += 1;

    player.answers.push({
      layer,
      answer,
      correct,
      at: Date.now(),
      attempt: stat.attempts,
    });

    if (!correct) {
      stat.wrongAttempts += 1;
      return {
        room: this.publicRoom(room),
        result: {
          playerId,
          layer,
          correct: false,
          feedback: `Incorreto. ${phase.wrongFeedback}`,
          hint: phase.hint,
        },
      };
    }

    stat.solved = true;
    stat.stars = starsFromAttempts(stat.attempts);
    stat.xp = stat.stars * 100;
    player.xp += stat.xp;
    if (this.nextLayerForPlayer(player) > phases.length && !player.finishedAt) {
      player.finishedAt = Date.now();
    }

    this.updateRoomProgress(room);

    return {
      room: this.publicRoom(room),
      result: {
        playerId,
        layer,
        correct: true,
        feedback: `Correto. ${phase.explanation}`,
        stars: stat.stars,
        xpEarned: stat.xp,
      },
    };
  }

  private updateRoomProgress(room: CompetitionRoom) {
    const players = Object.values(room.players);
    if (!players.length) return;
    const allPlayersFinished = players.every(
      (player) => this.nextLayerForPlayer(player) > phases.length,
    );
    if (allPlayersFinished) {
      room.status = 'finished';
      return;
    }
    room.currentLayer = players.reduce((max, player) => {
      const playerLayer = Math.min(this.nextLayerForPlayer(player), phases.length);
      return Math.max(max, playerLayer);
    }, 1);
  }

  private createPlayer(name: string): CompetitionPlayer {
    return {
      id: randomUUID(),
      name,
      xp: 0,
      stats: buildEmptyLayerStats(),
      answers: [],
    };
  }

  private nextLayerForPlayer(player: CompetitionPlayer) {
    const solvedLayers = Object.values(player.stats).filter((s) => s.solved).length;
    return solvedLayers + 1;
  }

  private toPublicPhase(phase: PhaseRecord) {
    const { correctAnswer, ...publicPhase } = phase;
    return publicPhase;
  }

  private withSessionStats(session: SessionRecord) {
    const totalAttempts = session.correctAttempts + session.wrongAttempts;
    const accuracy = totalAttempts
      ? Math.round((session.correctAttempts / totalAttempts) * 100)
      : 0;
    return { ...session, totalAttempts, accuracy };
  }

  private publicRoom(room: CompetitionRoom) {
    const now = Date.now();
    const scoreboard = Object.values(room.players)
      .map((player) => ({
        playerId: player.id,
        playerName: player.name,
        xp: player.xp,
        solvedLayers: Object.values(player.stats).filter((s) => s.solved).length,
        wrongAttempts: Object.values(player.stats).reduce(
          (acc, s) => acc + s.wrongAttempts,
          0,
        ),
        elapsedSeconds: player.startedAt
          ? Math.max(
              0,
              Math.floor(((player.finishedAt ?? now) - player.startedAt) / 1000),
            )
          : 0,
        finishedAt: player.finishedAt ?? null,
      }))
      .sort((a, b) => {
        if (b.solvedLayers !== a.solvedLayers) return b.solvedLayers - a.solvedLayers;
        if (b.xp !== a.xp) return b.xp - a.xp;
        if (a.finishedAt && b.finishedAt && a.elapsedSeconds !== b.elapsedSeconds) {
          return a.elapsedSeconds - b.elapsedSeconds;
        }
        return a.wrongAttempts - b.wrongAttempts;
      });

    const players = Object.values(room.players).map((player) => ({
      id: player.id,
      name: player.name,
      xp: player.xp,
      solvedLayers: Object.values(player.stats).filter((s) => s.solved).length,
      wrongAttempts: Object.values(player.stats).reduce(
        (acc, s) => acc + s.wrongAttempts,
        0,
      ),
      elapsedSeconds: player.startedAt
        ? Math.max(
            0,
            Math.floor(((player.finishedAt ?? now) - player.startedAt) / 1000),
          )
        : 0,
      finishedAt: player.finishedAt ?? null,
    }));

    const host = room.players[room.hostPlayerId];

    return {
      code: room.code,
      name: room.name,
      hostPlayerId: room.hostPlayerId,
      hostName: host?.name ?? null,
      status: room.status,
      createdAt: room.createdAt,
      startedAt: room.startedAt ?? null,
      currentLayer: room.currentLayer,
      playerCount: players.length,
      players,
      scoreboard,
    };
  }

  private findPhase(layer: number) {
    const phase = phases.find((item) => item.layer === layer);
    if (!phase) throw new NotFoundException(`Layer ${layer} not found`);
    return phase;
  }

  private findRoom(code: string) {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new NotFoundException(`Room ${code} not found`);
    return room;
  }

  private generateRoomCode() {
    let code = '';
    do {
      code = Math.random().toString(36).slice(2, 8).toUpperCase();
    } while (this.rooms.has(code));
    return code;
  }

  private isAnswerCorrect(phase: PhaseRecord, answer: unknown) {
    const user = this.normalize(answer);
    const expected = this.normalize(phase.correctAnswer);
    return JSON.stringify(user) === JSON.stringify(expected);
  }

  private normalize(value: unknown): unknown {
    if (typeof value === 'string')
      return value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (Array.isArray(value)) return value.map((item) => this.normalize(item));
    return value;
  }
}
