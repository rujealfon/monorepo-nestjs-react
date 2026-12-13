import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, eq } from 'drizzle-orm';

import type { Database } from '../database/database.js';
import { tasks } from './tasks.schema.js';
import type { InsertTask, PatchTask, Task } from './tasks.schema.js';

@Injectable()
export class TasksRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  list(): Promise<Task[]> {
    return this.db.select().from(tasks).orderBy(asc(tasks.id));
  }

  async findById(id: number): Promise<Task | undefined> {
    const [task] = await this.db.select().from(tasks).where(eq(tasks.id, id));
    return task;
  }

  async create(values: InsertTask): Promise<Task> {
    const [task] = await this.db.insert(tasks).values(values).returning();
    return task;
  }

  // One statement: a task deleted concurrently is simply not found, never
  // recreated.
  async update(id: number, changes: PatchTask): Promise<Task | undefined> {
    const [task] = await this.db
      .update(tasks)
      .set(changes)
      .where(eq(tasks.id, id))
      .returning();
    return task;
  }

  async remove(id: number): Promise<boolean> {
    const deleted = await this.db
      .delete(tasks)
      .where(eq(tasks.id, id))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  }
}
