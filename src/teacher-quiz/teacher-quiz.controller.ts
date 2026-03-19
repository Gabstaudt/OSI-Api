import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { QuizMode, QuizQuestionType } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { TeacherQuizService } from './teacher-quiz.service';

@Controller()
export class TeacherQuizController {
  constructor(
    private readonly teacherQuizService: TeacherQuizService,
    private readonly authService: AuthService,
  ) {}

  @Get('teacher/quizzes')
  async listTeacherQuizzes(@Headers('authorization') authorization?: string) {
    const user = await this.authService.getAuthenticatedUser(authorization);
    return this.teacherQuizService.listTeacherQuizzes(user);
  }

  @Post('teacher/quizzes')
  async createQuiz(
    @Headers('authorization') authorization: string | undefined,
    @Body()
    body: {
      title: string;
      description?: string;
      isPublished?: boolean;
      questions: Array<{
        title: string;
        osiLayer: number;
        type: QuizQuestionType;
        narrative: string;
        instruction: string;
        options?: string[];
        correctAnswer: string | number | string[];
        hint: string;
        mentorTitle?: string;
        mentorContent?: string;
        explanation: string;
        wrongFeedback: string;
        referenceImage?: string;
        referenceImageAlt?: string;
      }>;
    },
  ) {
    const user = await this.authService.getAuthenticatedUser(authorization);
    return this.teacherQuizService.createQuiz(user, body);
  }

  @Get('teacher/quizzes/:quizId')
  async getTeacherQuiz(
    @Headers('authorization') authorization: string | undefined,
    @Param('quizId') quizId: string,
  ) {
    const user = await this.authService.getAuthenticatedUser(authorization);
    return this.teacherQuizService.getTeacherQuiz(user, quizId);
  }

  @Post('teacher/quizzes/:quizId/rooms')
  async createQuizRoom(
    @Headers('authorization') authorization: string | undefined,
    @Param('quizId') quizId: string,
    @Body() body: { name: string; mode: QuizMode },
  ) {
    const user = await this.authService.getAuthenticatedUser(authorization);
    return this.teacherQuizService.createQuizRoom(user, quizId, body);
  }

  @Post('quiz-rooms/:code/join')
  joinQuizRoom(
    @Param('code') code: string,
    @Body() body: { name: string; userId?: string },
  ) {
    return this.teacherQuizService.joinQuizRoom(code, body);
  }

  @Get('quiz-rooms/:code')
  getQuizRoom(@Param('code') code: string) {
    return this.teacherQuizService.getQuizRoom(code);
  }
}
