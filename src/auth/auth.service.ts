import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password.trim();

    if (!name || !email || !password) {
      throw new BadRequestException('Name, email and password are required.');
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new BadRequestException('Email already registered.');
    }

    const user = await this.prisma.user.create({
      data: {
        name,
        email,
        role: input.role,
        passwordHash: this.hashPassword(password),
      },
    });

    const session = await this.createSession(user.id);
    return {
      token: session.token,
      user: this.toPublicUser(user),
    };
  }

  async login(input: { email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const password = input.password.trim();
    if (!email || !password) {
      throw new BadRequestException('Email and password are required.');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !this.verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const session = await this.createSession(user.id);
    return {
      token: session.token,
      user: this.toPublicUser(user),
    };
  }

  async getAuthenticatedUser(authorization?: string) {
    const token = this.extractBearerToken(authorization);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    const session = await this.prisma.authSession.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session expired or invalid.');
    }

    return session.user;
  }

  async me(authorization?: string) {
    const user = await this.getAuthenticatedUser(authorization);
    return this.toPublicUser(user);
  }

  private async createSession(userId: string) {
    const token = randomBytes(32).toString('hex');
    return this.prisma.authSession.create({
      data: {
        token,
        userId,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
      },
    });
  }

  private hashPassword(password: string) {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  private verifyPassword(password: string, stored: string) {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const derived = scryptSync(password, salt, 64);
    const existing = Buffer.from(hash, 'hex');
    return derived.length === existing.length && timingSafeEqual(derived, existing);
  }

  private extractBearerToken(authorization?: string) {
    if (!authorization) return null;
    const [type, token] = authorization.split(' ');
    if (type !== 'Bearer' || !token) return null;
    return token.trim();
  }

  private toPublicUser(user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  }) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }
}
