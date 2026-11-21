import { Module } from '@nestjs/common';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

/** Konta użytkowników – panel admina (`/admin/users`). */
@Module({ controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}
