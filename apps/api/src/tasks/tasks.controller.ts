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
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { problemDetailsSchema } from '../common/problem-details.schema.js';
import { TasksRepository } from './tasks.repository.js';
import {
  insertTaskSchema,
  patchTaskSchema,
  taskResponseSchema,
} from './tasks.schema.js';
import type { InsertTask, PatchTask, Task } from './tasks.schema.js';

// Plain decimal digits only, so `0x10` or `1e1` are not aliases of another id.
// Ids are Postgres `bigint`, read as JS numbers: anything above
// Number.MAX_SAFE_INTEGER (2^53 - 1) is a 400, not a rounded lookup.
const idSchema = z
  .string()
  .regex(/^[1-9]\d{0,15}$/, 'Expected a positive integer id')
  .meta({ description: 'A positive integer, at most 9007199254740991' })
  .transform(Number)
  .pipe(z.number().max(Number.MAX_SAFE_INTEGER));

const invalidRequest = {
  description: 'The body or the id failed validation',
  standardSchema: problemDetailsSchema,
};
const taskNotFound = {
  description: 'No task has this id',
  standardSchema: problemDetailsSchema,
};

@ApiTags('tasks')
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksRepository) {}

  @Get()
  @ApiOkResponse({
    description: 'Every task, oldest first',
    standardSchema: taskResponseSchema,
    isArray: true,
  })
  list(): Promise<Task[]> {
    return this.tasks.list();
  }

  @Post()
  @ApiCreatedResponse({
    description: 'The created task',
    standardSchema: taskResponseSchema,
  })
  @ApiBadRequestResponse(invalidRequest)
  create(@Body({ schema: insertTaskSchema }) body: InsertTask): Promise<Task> {
    return this.tasks.create(body);
  }

  @Get(':id')
  @ApiOkResponse({
    description: 'The task',
    standardSchema: taskResponseSchema,
  })
  @ApiBadRequestResponse(invalidRequest)
  @ApiNotFoundResponse(taskNotFound)
  async findOne(@Param('id', { schema: idSchema }) id: number): Promise<Task> {
    return orNotFound(await this.tasks.findById(id));
  }

  @Patch(':id')
  @ApiOkResponse({
    description: 'The updated task',
    standardSchema: taskResponseSchema,
  })
  @ApiBadRequestResponse(invalidRequest)
  @ApiNotFoundResponse(taskNotFound)
  async update(
    @Param('id', { schema: idSchema }) id: number,
    @Body({ schema: patchTaskSchema }) body: PatchTask,
  ): Promise<Task> {
    return orNotFound(await this.tasks.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The task was deleted' })
  @ApiBadRequestResponse(invalidRequest)
  @ApiNotFoundResponse(taskNotFound)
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
