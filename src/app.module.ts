import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { GameModule } from './game/game.module';
import { PrismaModule } from './prisma/prisma.module';
import { TeacherQuizModule } from './teacher-quiz/teacher-quiz.module';

@Module({
  imports: [PrismaModule, AuthModule, GameModule, TeacherQuizModule],
  controllers: [AppController],
})
export class AppModule {}
