import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TeacherQuizController } from './teacher-quiz.controller';
import { TeacherQuizService } from './teacher-quiz.service';

@Module({
  imports: [AuthModule],
  controllers: [TeacherQuizController],
  providers: [TeacherQuizService],
})
export class TeacherQuizModule {}
