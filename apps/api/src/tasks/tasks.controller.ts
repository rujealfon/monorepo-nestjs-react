import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { z } from 'zod';

import { TasksRepository } from './tasks.repository.js';
import { insertTaskSchema, patchTaskSchema } from './tasks.schema.js';
import type { InsertTask, PatchTask, Task } from './tasks.schema.js';

// Plain decimal digits only, so `0x10` or `1e1` are not aliases of another id.
// Postgres `integer` tops out at 2^31 - 1: a larger id is a 400, not a 500
// from the database.
const idSchema = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'Expected a positive integer id')
  .transform(Number)
  .pipe(z.number().max(2_147_483_647));

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksRepository) {}

  @Get()
  list(): Promise<Task[]> {
    return this.tasks.list();
  }

  @Post()
  create(@Body({ schema: insertTaskSchema }) body: InsertTask): Promise<Task> {
    return this.tasks.create(body);
  }

  @Get(':id')
  async findOne(@Param('id', { schema: idSchema }) id: number): Promise<Task> {
    return orNotFound(await this.tasks.findById(id));
  }

  @Patch(':id')
  async update(
    @Param('id', { schema: idSchema }) id: number,
    @Body({ schema: patchTaskSchema }) body: PatchTask,
  ): Promise<Task> {
    return orNotFound(await this.tasks.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', { schema: idSchema }) id: number): Promise<void> {
    if (!(await this.tasks.remove(id))) {
      throw new NotFoundException('Task not found');
    }
  }
}

function orNotFound(task: Task | undefined): Task {
  if (!task) {
    throw new NotFoundException('Task not found');
  }
  return task;
}
