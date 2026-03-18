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

  @Get('final-mission')
  getFinalMission() {
    return this.gameService.getFinalMission();
  }

  @Post('final-mission/validate')
  validateFinalMission(@Body() body: { selectedIndex: number }) {
    return this.gameService.validateFinalMission(Number(body?.selectedIndex));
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

  @Get('noc/rooms')
  listNocRooms() {
    return this.gameService.listNocRooms();
  }

  @Post('noc/rooms')
  createNocRoom(@Body() body: { name: string; hostName: string }) {
    return this.gameService.createNocRoom(body?.name, body?.hostName);
  }

  @Post('noc/rooms/:roomCode/join')
  joinNocRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerName: string },
  ) {
    return this.gameService.joinNocRoom(roomCode, body?.playerName);
  }

  @Get('noc/rooms/:roomCode')
  getNocRoom(@Param('roomCode') roomCode: string) {
    return this.gameService.getNocRoom(roomCode);
  }

  @Post('noc/rooms/:roomCode/start')
  startNocRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerId: string },
  ) {
    return this.gameService.startNocRoom(roomCode, body?.playerId);
  }

  @Get('noc/rooms/:roomCode/view/:playerId')
  getNocPlayerView(
    @Param('roomCode') roomCode: string,
    @Param('playerId') playerId: string,
  ) {
    return this.gameService.getNocPlayerView(roomCode, playerId);
  }

  @Post('noc/rooms/:roomCode/action')
  submitNocAction(
    @Param('roomCode') roomCode: string,
    @Body()
    body: {
      playerId: string;
      selectedAction?: string;
      sequence?: string[];
    },
  ) {
    return this.gameService.submitNocAction(roomCode, body?.playerId, {
      selectedAction: body?.selectedAction,
      sequence: body?.sequence,
    });
  }

  @Get('cooper/rooms')
  listCooperRooms() {
    return this.gameService.listCooperRooms();
  }

  @Post('cooper/rooms')
  createCooperRoom(@Body() body: { name: string; hostName: string }) {
    return this.gameService.createCooperRoom(body?.name, body?.hostName);
  }

  @Post('cooper/rooms/:roomCode/join')
  joinCooperRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerName: string },
  ) {
    return this.gameService.joinCooperRoom(roomCode, body?.playerName);
  }

  @Get('cooper/rooms/:roomCode')
  getCooperRoom(@Param('roomCode') roomCode: string) {
    return this.gameService.getCooperRoom(roomCode);
  }

  @Post('cooper/rooms/:roomCode/start')
  startCooperRoom(
    @Param('roomCode') roomCode: string,
    @Body() body: { playerId: string },
  ) {
    return this.gameService.startCooperRoom(roomCode, body?.playerId);
  }

  @Get('cooper/rooms/:roomCode/view/:playerId')
  getCooperPlayerView(
    @Param('roomCode') roomCode: string,
    @Param('playerId') playerId: string,
  ) {
    return this.gameService.getCooperPlayerView(roomCode, playerId);
  }

  @Post('cooper/rooms/:roomCode/action')
  submitCooperAction(
    @Param('roomCode') roomCode: string,
    @Body()
    body: {
      playerId: string;
      type: string;
      routePath?: string;
      gateway?: string;
      ttl?: string;
      dnsServer?: string;
      sequence?: string[];
      decodedText?: string;
      cables?: string[];
      cableType?: string;
    },
  ) {
    return this.gameService.submitCooperAction(roomCode, body?.playerId, {
      type: body?.type,
      routePath: body?.routePath,
      gateway: body?.gateway,
      ttl: body?.ttl,
      dnsServer: body?.dnsServer,
      sequence: body?.sequence,
      decodedText: body?.decodedText,
      cables: body?.cables,
      cableType: body?.cableType,
    });
  }
}
