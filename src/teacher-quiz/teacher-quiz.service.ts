import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  QuizMode,
  QuizQuestionType,
  RoomStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface CreateQuestionInput {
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
}

@Injectable()
export class TeacherQuizService {
  constructor(private readonly prisma: PrismaService) {}

  async listTeacherQuizzes(user: { id: string; role: UserRole }) {
    this.assertTeacher(user);
    const quizzes = await this.prisma.quiz.findMany({
      where: { teacherId: user.id },
      include: { questions: { orderBy: { order: 'asc' } }, rooms: true },
      orderBy: { updatedAt: 'desc' },
    });

    return quizzes.map((quiz) => this.toPublicQuiz(quiz));
  }

  async createQuiz(
    user: { id: string; role: UserRole },
    body: {
      title: string;
      description?: string;
      isPublished?: boolean;
      questions: CreateQuestionInput[];
    },
  ) {
    this.assertTeacher(user);
    if (!body.title?.trim()) {
      throw new BadRequestException('Quiz title is required.');
    }
    if (!body.questions?.length) {
      throw new BadRequestException('At least one question is required.');
    }

    const quiz = await this.prisma.quiz.create({
      data: {
        teacherId: user.id,
        title: body.title.trim(),
        description: body.description?.trim() || null,
        isPublished: body.isPublished ?? false,
        questions: {
          create: body.questions.map((question, index) =>
            this.toQuestionCreateInput(question, index + 1),
          ),
        },
      },
      include: { questions: { orderBy: { order: 'asc' } }, rooms: true },
    });

    return this.toPublicQuiz(quiz);
  }

  async getTeacherQuiz(user: { id: string; role: UserRole }, quizId: string) {
    this.assertTeacher(user);
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: quizId, teacherId: user.id },
      include: { questions: { orderBy: { order: 'asc' } }, rooms: true },
    });
    if (!quiz) {
      throw new NotFoundException(`Quiz ${quizId} not found.`);
    }
    return this.toPublicQuiz(quiz);
  }

  async createQuizRoom(
    user: { id: string; role: UserRole; name: string },
    quizId: string,
    body: { name: string; mode: QuizMode },
  ) {
    this.assertTeacher(user);
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: quizId, teacherId: user.id },
    });
    if (!quiz) {
      throw new NotFoundException(`Quiz ${quizId} not found.`);
    }
    if (!quiz.isPublished) {
      throw new BadRequestException('Publish the quiz before creating rooms.');
    }

    const room = await this.prisma.quizRoom.create({
      data: {
        code: await this.generateQuizRoomCode(),
        name: body.name?.trim() || `${quiz.title} Room`,
        mode: body.mode,
        hostUserId: user.id,
        quizId: quiz.id,
        participants: {
          create: {
            name: user.name,
            userId: user.id,
          },
        },
      },
      include: {
        quiz: true,
        participants: true,
      },
    });

    return this.toPublicRoom(room);
  }

  async joinQuizRoom(code: string, body: { name: string; userId?: string }) {
    const room = await this.prisma.quizRoom.findUnique({
      where: { code: code.toUpperCase() },
      include: { quiz: true, participants: true },
    });
    if (!room) {
      throw new NotFoundException(`Quiz room ${code} not found.`);
    }
    if (room.status !== RoomStatus.waiting) {
      throw new BadRequestException('Room already started.');
    }
    if (!body.name?.trim()) {
      throw new BadRequestException('Participant name is required.');
    }

    await this.prisma.quizRoomParticipant.create({
      data: {
        roomCode: room.code,
        name: body.name.trim(),
        userId: body.userId?.trim() || null,
      },
    });

    const updated = await this.prisma.quizRoom.findUniqueOrThrow({
      where: { code: room.code },
      include: { quiz: true, participants: true },
    });

    return this.toPublicRoom(updated);
  }

  async getQuizRoom(code: string) {
    const room = await this.prisma.quizRoom.findUnique({
      where: { code: code.toUpperCase() },
      include: {
        quiz: {
          include: {
            questions: { orderBy: { order: 'asc' } },
          },
        },
        participants: true,
      },
    });
    if (!room) {
      throw new NotFoundException(`Quiz room ${code} not found.`);
    }

    return {
      ...this.toPublicRoom(room),
      quiz: {
        id: room.quiz.id,
        title: room.quiz.title,
        description: room.quiz.description,
        questions: room.quiz.questions.map((question) =>
          this.toPublicQuestion(question),
        ),
      },
    };
  }

  private assertTeacher(user: { role: UserRole }) {
    if (user.role !== UserRole.teacher) {
      throw new ForbiddenException('Teacher role required.');
    }
  }

  private toQuestionCreateInput(question: CreateQuestionInput, order: number) {
    if (!question.title?.trim()) {
      throw new BadRequestException(`Question ${order} requires a title.`);
    }
    if (question.osiLayer < 1 || question.osiLayer > 7) {
      throw new BadRequestException(`Question ${order} must target an OSI layer between 1 and 7.`);
    }

    return {
      order,
      title: question.title.trim(),
      osiLayer: question.osiLayer,
      type: question.type,
      narrative: question.narrative?.trim() || '',
      instruction: question.instruction?.trim() || '',
      options: question.options?.length
        ? (question.options as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      correctAnswer: question.correctAnswer as Prisma.InputJsonValue,
      hint: question.hint?.trim() || '',
      mentorTitle: question.mentorTitle?.trim() || null,
      mentorContent: question.mentorContent?.trim() || null,
      explanation: question.explanation?.trim() || '',
      wrongFeedback: question.wrongFeedback?.trim() || '',
      referenceImage: question.referenceImage?.trim() || null,
      referenceImageAlt: question.referenceImageAlt?.trim() || null,
    };
  }

  private toPublicQuiz(quiz: {
    id: string;
    title: string;
    description: string | null;
    isPublished: boolean;
    createdAt: Date;
    updatedAt: Date;
    questions?: Array<{
      id: string;
      order: number;
      title: string;
      osiLayer: number;
      type: QuizQuestionType;
      narrative: string;
      instruction: string;
      options: unknown;
      correctAnswer: unknown;
      hint: string;
      mentorTitle: string | null;
      mentorContent: string | null;
      explanation: string;
      wrongFeedback: string;
      referenceImage: string | null;
      referenceImageAlt: string | null;
    }>;
    rooms?: Array<{ code: string; mode: QuizMode; status: RoomStatus }>;
  }) {
    return {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      isPublished: quiz.isPublished,
      createdAt: quiz.createdAt,
      updatedAt: quiz.updatedAt,
      questionCount: quiz.questions?.length ?? 0,
      questions: (quiz.questions ?? []).map((question) => this.toPublicQuestion(question)),
      rooms:
        quiz.rooms?.map((room) => ({
          code: room.code,
          mode: room.mode,
          status: room.status,
        })) ?? [],
    };
  }

  private toPublicQuestion(question: {
    id: string;
    order: number;
    title: string;
    osiLayer: number;
    type: QuizQuestionType;
    narrative: string;
    instruction: string;
    options: unknown;
    correctAnswer: unknown;
    hint: string;
    mentorTitle: string | null;
    mentorContent: string | null;
    explanation: string;
    wrongFeedback: string;
    referenceImage: string | null;
    referenceImageAlt: string | null;
  }) {
    return {
      id: question.id,
      order: question.order,
      title: question.title,
      osiLayer: question.osiLayer,
      type: question.type,
      narrative: question.narrative,
      instruction: question.instruction,
      options: question.options,
      correctAnswer: question.correctAnswer,
      hint: question.hint,
      mentorTitle: question.mentorTitle,
      mentorContent: question.mentorContent,
      explanation: question.explanation,
      wrongFeedback: question.wrongFeedback,
      referenceImage: question.referenceImage,
      referenceImageAlt: question.referenceImageAlt,
    };
  }

  private toPublicRoom(room: {
    code: string;
    name: string;
    mode: QuizMode;
    status: RoomStatus;
    createdAt: Date;
    startedAt?: Date | null;
    quiz: { id: string; title: string };
    participants: Array<{ id: string; name: string; userId: string | null; joinedAt: Date }>;
  }) {
    return {
      code: room.code,
      name: room.name,
      mode: room.mode,
      status: room.status,
      createdAt: room.createdAt,
      startedAt: room.startedAt ?? null,
      quiz: {
        id: room.quiz.id,
        title: room.quiz.title,
      },
      participants: room.participants.map((participant) => ({
        id: participant.id,
        name: participant.name,
        userId: participant.userId,
        joinedAt: participant.joinedAt,
      })),
    };
  }

  private async generateQuizRoomCode() {
    let code = '';
    do {
      code = Math.random().toString(36).slice(2, 8).toUpperCase();
    } while (await this.prisma.quizRoom.findUnique({ where: { code } }));
    return code;
  }
}
