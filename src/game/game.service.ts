import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { phases } from './phases.data';
import {
  CompetitionPlayer,
  CompetitionRoom,
  NocPlayer,
  NocRoleKey,
  NocRoom,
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

interface NocScenarioBase {
  id: string;
  title: string;
  problem: string;
  role: NocRoleKey;
  analystLogs: string[];
  operatorActions: string[];
  eventPool: string[];
}

type NocScenario =
  | (NocScenarioBase & { kind: 'single'; correctAction: string })
  | (NocScenarioBase & { kind: 'sequence'; correctSequence: string[] });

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

const nocRoleGroups: NocRoleKey[][] = [
  ['fisico', 'enlace'],
  ['rede', 'transporte'],
  ['sessao', 'apresentacao', 'aplicacao'],
];

const nocAllRoles: NocRoleKey[] = nocRoleGroups.flat();

const nocScenarios: NocScenario[] = [
  {
    id: 'cable-offline',
    title: 'Missao 1 - Cabo desconectado',
    problem: 'Backbone sem conectividade entre Router e Server.',
    role: 'fisico',
    analystLogs: [
      'Link entre Router e Server aparece down',
      'Switch reporta perda de sinal no uplink',
      'Pacotes nao alcancam o servidor',
    ],
    operatorActions: ['CABO_OK'],
    kind: 'single',
    correctAction: 'CABO_OK',
    eventPool: ['Signal low', 'Porta fisica down', 'Erro de transmissao detectado'],
  },
  {
    id: 'route-fail',
    title: 'Missao 2 - Rota incorreta',
    problem: 'No route to host para o servidor principal.',
    role: 'rede',
    analystLogs: [
      'Traceroute para em R2',
      'Tabela aponta rota antiga para R4',
      'TTL expira antes do destino',
    ],
    operatorActions: ['ROTA_OK'],
    kind: 'single',
    correctAction: 'ROTA_OK',
    eventPool: ['TTL expirando', 'Rota oscilando', 'Congestionamento no backbone'],
  },
  {
    id: 'dns-down',
    title: 'Missao 3 - DNS fora do ar',
    problem: 'Usuarios acessam por IP, mas dominio nao resolve.',
    role: 'aplicacao',
    analystLogs: [
      'DNS lookup failed',
      'HTTP 200 ao acessar por IP',
      'Resolver principal sem resposta',
    ],
    operatorActions: ['DNS_OK'],
    kind: 'single',
    correctAction: 'DNS_OK',
    eventPool: ['DNS server down', 'Timeout no resolver', 'Falha de lookup'],
  },
  {
    id: 'handshake-fail',
    title: 'Missao 4 - Handshake TCP falhando',
    problem: 'Conexao nao estabelece no servico interno.',
    role: 'transporte',
    analystLogs: [
      'Manual: iniciar com SYN',
      'Depois aguardar SYN-ACK',
      'Finalizar com ACK',
    ],
    operatorActions: ['SYN', 'ACK', 'SYN-ACK'],
    kind: 'sequence',
    correctSequence: ['SYN', 'SYN-ACK', 'ACK'],
    eventPool: ['Conexao resetada', 'Pacote fora de ordem', 'SYN flood suspeito'],
  },
  {
    id: 'data-corrupted',
    title: 'Missao 5 - Dados corrompidos',
    problem: 'Payload chega codificado e ilegivel na aplicacao.',
    role: 'apresentacao',
    analystLogs: [
      'Mensagem recebida: cmVkZSByZXN0YXVyYWRh',
      'Codificacao esperada: Base64',
      'Sistema nao interpreta payload atual',
    ],
    operatorActions: ['DECODE_OK'],
    kind: 'single',
    correctAction: 'DECODE_OK',
    eventPool: ['Payload corrompido', 'Erro de codificacao', 'Falha de decodificacao'],
  },
  {
    id: 'final-incident',
    title: 'Missao Final - Incidente completo',
    problem: 'Sistema interno indisponivel para toda empresa.',
    role: 'rede',
    analystLogs: [
      'Aplicacao: HTTP 503',
      'Transporte: Connection timeout',
      'Rede: No route to host',
      'Fisica: Signal OK',
    ],
    operatorActions: ['INCIDENTE_OK'],
    kind: 'single',
    correctAction: 'INCIDENTE_OK',
    eventPool: ['Incidente critico', 'SLA em risco', 'Escalonamento automatico'],
  },
];

@Injectable()
export class GameService {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly rooms = new Map<string, CompetitionRoom>();
  private readonly nocRooms = new Map<string, NocRoom>();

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

    const code = this.generateRoomCode(this.rooms);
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

  listNocRooms() {
    return [...this.nocRooms.values()].map((room) => this.publicNocRoom(room));
  }

  createNocRoom(name: string, hostName: string) {
    const trimmedHost = (hostName || '').trim();
    if (!trimmedHost) throw new BadRequestException('Host name is required.');
    const code = this.generateRoomCode(this.nocRooms);
    const host = this.createNocPlayer(trimmedHost);
    const room: NocRoom = {
      code,
      name: name || 'NOC Room',
      status: 'waiting',
      createdAt: Date.now(),
      hostPlayerId: host.id,
      playerOrder: [host.id],
      players: { [host.id]: host },
      currentScenarioIndex: 0,
      events: [],
    };
    this.assignNocRoles(room);
    this.nocRooms.set(code, room);
    return { room: this.publicNocRoom(room), playerId: host.id };
  }

  joinNocRoom(code: string, playerName: string) {
    const room = this.findNocRoom(code);
    if (room.status !== 'waiting') {
      throw new BadRequestException('NOC room already started.');
    }
    const trimmed = (playerName || '').trim();
    if (!trimmed) throw new BadRequestException('Player name is required.');
    const player = this.createNocPlayer(trimmed);
    room.players[player.id] = player;
    room.playerOrder.push(player.id);
    this.assignNocRoles(room);
    return { room: this.publicNocRoom(room), playerId: player.id };
  }

  getNocRoom(code: string) {
    return this.publicNocRoom(this.findNocRoom(code));
  }

  startNocRoom(code: string, playerId: string) {
    const room = this.findNocRoom(code);
    if (room.hostPlayerId !== playerId) {
      throw new BadRequestException('Only host can start NOC room.');
    }
    if (room.playerOrder.length < 1) {
      throw new BadRequestException('At least one player is required.');
    }
    room.status = 'running';
    room.currentScenarioIndex = 0;
    room.events = [];
    this.assignNocRoles(room);
    return this.publicNocRoom(room);
  }

  getNocPlayerView(code: string, playerId: string) {
    const room = this.findNocRoom(code);
    const player = room.players[playerId];
    if (!player) throw new NotFoundException(`Player ${playerId} not found`);
    const scenario = nocScenarios[room.currentScenarioIndex] ?? null;
    const analystId = this.getRoundAnalystId(room);
    const operatorId = this.getRoundOperatorId(room, scenario ?? undefined);
    const isAnalyst = analystId === playerId;
    const isOperator = operatorId === playerId;
    const operatorAllowed = Boolean(scenario && operatorId);

    return {
      room: this.publicNocRoom(room),
      view: {
        isAnalyst,
        isOperator,
        analystName: analystId ? room.players[analystId]?.name ?? null : null,
        operatorName: operatorId ? room.players[operatorId]?.name ?? null : null,
        operatorAllowed,
        scenario: scenario
          ? {
              id: scenario.id,
              title: scenario.title,
              problem: scenario.problem,
              role: scenario.role,
              kind: scenario.kind,
              analystLogs: isAnalyst ? scenario.analystLogs : [],
              operatorActions: isOperator ? scenario.operatorActions : [],
            }
          : null,
      },
    };
  }

  submitNocAction(
    code: string,
    playerId: string,
    payload: { selectedAction?: string; sequence?: string[] },
  ) {
    const room = this.findNocRoom(code);
    if (room.status !== 'running') {
      throw new BadRequestException('NOC room is not running.');
    }
    const scenario = nocScenarios[room.currentScenarioIndex];
    if (!scenario) {
      room.status = 'finished';
      return { room: this.publicNocRoom(room), result: { correct: true, feedback: 'Missao finalizada.' } };
    }

    const operatorId = this.getRoundOperatorId(room, scenario);
    const analystId = this.getRoundAnalystId(room);
    if (!operatorId || !analystId) {
      throw new BadRequestException('Invalid player assignment.');
    }
    if (playerId !== operatorId) {
      throw new BadRequestException('Only the current operator can execute action.');
    }

    const operator = room.players[operatorId];
    const analyst = room.players[analystId];
    if (!operator || !analyst) throw new BadRequestException('Invalid round players.');
    if (!operator.roles.includes(scenario.role)) {
      throw new BadRequestException(`Operator lacks required role: ${scenario.role}.`);
    }

    let correct = false;
    if (scenario.kind === 'single') {
      correct = (payload.selectedAction || '').trim() === scenario.correctAction;
    } else {
      const sequence = payload.sequence ?? [];
      correct = JSON.stringify(sequence) === JSON.stringify(scenario.correctSequence);
    }

    if (!correct) {
      operator.wrongActions += 1;
      room.events = [this.pickNocEvent(scenario), ...room.events].slice(0, 5);
      return {
        room: this.publicNocRoom(room),
        result: {
          correct: false,
          feedback:
            'Acao incorreta. Reavaliem logs e coordenem nova execucao.',
        },
      };
    }

    analyst.points += 100;
    if (analyst.id === operator.id) {
      operator.points += 50;
    } else {
      operator.points += 100;
    }
    room.events = [this.pickNocEvent(scenario), ...room.events].slice(0, 5);
    room.currentScenarioIndex += 1;
    if (room.currentScenarioIndex >= nocScenarios.length) {
      room.status = 'finished';
    }

    return {
      room: this.publicNocRoom(room),
      result: {
        correct: true,
        feedback: 'Correto. Diagnostico e execucao alinhados.',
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

  private createNocPlayer(name: string): NocPlayer {
    return {
      id: randomUUID(),
      name,
      roles: [],
      points: 0,
      wrongActions: 0,
    };
  }

  private assignNocRoles(room: NocRoom) {
    const ids = room.playerOrder;
    const rolesById: Record<string, NocRoleKey[]> = {};
    ids.forEach((id) => {
      rolesById[id] = [];
    });
    if (!ids.length) return;

    if (ids.length === 1) {
      rolesById[ids[0]] = [...nocAllRoles];
    } else if (ids.length === 2) {
      rolesById[ids[0]] = ['fisico', 'enlace', 'rede'];
      rolesById[ids[1]] = ['transporte', 'sessao', 'apresentacao', 'aplicacao'];
    } else if (ids.length === 3) {
      rolesById[ids[0]] = ['fisico', 'enlace'];
      rolesById[ids[1]] = ['rede', 'transporte'];
      rolesById[ids[2]] = ['sessao', 'apresentacao', 'aplicacao'];
    } else if (ids.length === 4) {
      rolesById[ids[0]] = ['fisico'];
      rolesById[ids[1]] = ['enlace'];
      rolesById[ids[2]] = ['rede'];
      rolesById[ids[3]] = ['transporte', 'sessao', 'apresentacao', 'aplicacao'];
    } else if (ids.length === 5) {
      rolesById[ids[0]] = ['fisico'];
      rolesById[ids[1]] = ['enlace'];
      rolesById[ids[2]] = ['rede'];
      rolesById[ids[3]] = ['transporte'];
      rolesById[ids[4]] = ['sessao', 'apresentacao', 'aplicacao'];
    } else if (ids.length === 6) {
      rolesById[ids[0]] = ['fisico'];
      rolesById[ids[1]] = ['enlace'];
      rolesById[ids[2]] = ['rede'];
      rolesById[ids[3]] = ['transporte'];
      rolesById[ids[4]] = ['sessao'];
      rolesById[ids[5]] = ['apresentacao', 'aplicacao'];
    } else {
      rolesById[ids[0]] = ['fisico'];
      rolesById[ids[1]] = ['enlace'];
      rolesById[ids[2]] = ['rede'];
      rolesById[ids[3]] = ['transporte'];
      rolesById[ids[4]] = ['sessao'];
      rolesById[ids[5]] = ['apresentacao'];
      rolesById[ids[6]] = ['aplicacao'];
      ids.slice(7).forEach((id, idx) => {
        rolesById[id] = [nocAllRoles[idx % nocAllRoles.length]];
      });
    }

    ids.forEach((id) => {
      room.players[id].roles = rolesById[id];
    });
  }

  private getRoundAnalystId(room: NocRoom) {
    if (!room.playerOrder.length) return null;
    return room.playerOrder[room.currentScenarioIndex % room.playerOrder.length];
  }

  private getRoundOperatorId(room: NocRoom, scenario?: NocScenario) {
    if (!room.playerOrder.length) return null;
    if (!scenario) {
      return room.playerOrder[(room.currentScenarioIndex + 1) % room.playerOrder.length];
    }
    const analystId = this.getRoundAnalystId(room);
    const candidate = room.playerOrder.find((id) => {
      if (id === analystId && room.playerOrder.length > 1) return false;
      return room.players[id]?.roles.includes(scenario.role);
    });
    if (candidate) return candidate;
    const fallbackWithRole = room.playerOrder.find((id) =>
      room.players[id]?.roles.includes(scenario.role),
    );
    if (fallbackWithRole) return fallbackWithRole;
    return room.playerOrder[(room.currentScenarioIndex + 1) % room.playerOrder.length];
  }

  private pickNocEvent(scenario: NocScenario) {
    const pool = scenario.eventPool;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private publicNocRoom(room: NocRoom) {
    const ranking = room.playerOrder
      .map((id) => room.players[id])
      .filter(Boolean)
      .map((player) => ({
        playerId: player.id,
        playerName: player.name,
        roles: player.roles,
        points: player.points,
        wrongActions: player.wrongActions,
      }))
      .sort((a, b) => b.points - a.points || a.wrongActions - b.wrongActions);

    return {
      code: room.code,
      name: room.name,
      status: room.status,
      createdAt: room.createdAt,
      hostPlayerId: room.hostPlayerId,
      currentScenarioIndex: room.currentScenarioIndex,
      totalScenarios: nocScenarios.length,
      players: room.playerOrder.map((id) => ({
        id,
        name: room.players[id].name,
        roles: room.players[id].roles,
        points: room.players[id].points,
      })),
      events: room.events,
      ranking,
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

  private findNocRoom(code: string) {
    const room = this.nocRooms.get(code.toUpperCase());
    if (!room) throw new NotFoundException(`NOC room ${code} not found`);
    return room;
  }

  private generateRoomCode(collection: Map<string, unknown>) {
    let code = '';
    do {
      code = Math.random().toString(36).slice(2, 8).toUpperCase();
    } while (collection.has(code));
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
