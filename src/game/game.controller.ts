import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { GameService } from './game.service';

@Controller('game')
export class GameController {
  constructor(private readonly gameService: GameService) {}

  @Get('phases')
  getPhases() {
    return this.gameService.getPhases();
  }

  @Get('phases/:layer')
  getPhase(@Param('layer', ParseIntPipe) layer: number) {
    return this.gameService.getPhase(layer);
  }

  @Post('validate')
  validateLayerAnswer(@Body() body: { layer: number; answer: unknown }) {
    return this.gameService.validateLayerAnswer(Number(body.layer), body.answer);
  }

  @Post('sessions')
  startSession(@Body() body: { playerName?: string }) {
    return this.gameService.startSession(body?.playerName);
  }

  @Get('sessions/:sessionId')
  getSession(@Param('sessionId') sessionId: string) {
    return this.gameService.getSession(sessionId);
  }

  @Post('sessions/:sessionId/answer')
  submitLayerAnswer(
    @Param('sessionId') sessionId: string,
    @Body() body: { layer: number; answer: unknown },
  ) {
    return this.gameService.submitLayerAnswer(
      sessionId,
      Number(body.layer),
      body.answer,
    );
  }

  @Get('competition/rooms')
  listRooms() {
    return this.gameService.listCompetitionRooms();
  }

  @Post('competition/rooms')
  createRoom(@Body() body: { name: string; hostName: string }) {
    return this.gameService.createCompetitionRoom(body?.name, body?.hostName);
  }

  @Post('competition/rooms/:roomCode/join')
  joinRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerName: string },
  ) {
    return this.gameService.joinCompetitionRoom(roomCode, body?.playerName);
  }

  @Get('competition/rooms/:roomCode')
  getRoom(@Param('roomCode') roomCode: string) {
    return this.gameService.getCompetitionRoom(roomCode);
  }

  @Get('competition/rooms/:roomCode/question')
  getRoomQuestion(@Param('roomCode') roomCode: string) {
    return this.gameService.getCompetitionQuestion(roomCode);
  }

  @Post('competition/rooms/:roomCode/start')
  startRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerId: string },
  ) {
    return this.gameService.startCompetitionRoom(roomCode, body?.playerId);
  }

  @Post('competition/rooms/:roomCode/answer')
  submitPlayerAnswer(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerId: string; layer: number; answer: unknown },
  ) {
    return this.gameService.submitPlayerAnswer(
      roomCode,
      body?.playerId,
      Number(body.layer),
      body.answer,
    );
  }
}
