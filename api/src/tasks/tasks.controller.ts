import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtGuard, UserId } from '../auth/jwt.guard';
import { TasksService } from './tasks.service';
import { CreateTaskDto, UpdateTaskDto } from './tasks.dto';

@Controller('tasks')
@UseGuards(JwtGuard)
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Get()
  list(@UserId() userId: string, @Query('upcoming') upcoming?: string) {
    return this.tasks.list(userId, { upcoming: upcoming === 'true' });
  }

  @Post()
  create(@UserId() userId: string, @Body() dto: CreateTaskDto) {
    return this.tasks.create(userId, dto);
  }

  @Patch(':id')
  update(@UserId() userId: string, @Param('id') id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(userId, id, dto);
  }

  @Delete(':id')
  remove(@UserId() userId: string, @Param('id') id: string) {
    return this.tasks.remove(userId, id);
  }

  /** Download the task as a calendar event (Google Calendar / Outlook / Apple). */
  @Get(':id/ics')
  async ics(@UserId() userId: string, @Param('id') id: string, @Res() res: Response) {
    const body = await this.tasks.ics(userId, id);
    res.type('text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="task-${id}.ics"`);
    res.send(body);
  }
}
