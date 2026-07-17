import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AccountingEventsService } from '../services/accounting-events.service';
import { CreateAccountingEventDto } from '../dto/create-accounting-event.dto';
import { UpdateAccountingEventDto } from '../dto/update-accounting-event.dto';
import { CreateMappingLineDto } from '../dto/create-mapping-line.dto';
import { UpdateMappingLineDto } from '../dto/update-mapping-line.dto';

@Controller('accounting')
export class AccountingEventsController {
  constructor(private readonly eventsService: AccountingEventsService) {}

  @Get('events')
  listEvents(
    @Query('is_active', new ParseBoolPipe({ optional: true })) isActive?: boolean,
  ) {
    return this.eventsService.listEvents(isActive);
  }

  @Get('events/:id')
  getEvent(@Param('id', ParseIntPipe) id: number) {
    return this.eventsService.getEventDetail(id);
  }

  @Post('events')
  createEvent(@Body() dto: CreateAccountingEventDto) {
    return this.eventsService.createEvent(dto);
  }

  @Put('events/:id')
  updateEvent(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAccountingEventDto) {
    return this.eventsService.updateEvent(id, dto);
  }

  @Post('events/:id/mapping-lines')
  createMappingLine(
    @Param('id', ParseIntPipe) eventId: number,
    @Body() dto: CreateMappingLineDto,
  ) {
    return this.eventsService.createMappingLine(eventId, dto);
  }

  @Put('mapping-lines/:id')
  updateMappingLine(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMappingLineDto) {
    return this.eventsService.updateMappingLine(id, dto);
  }

  @Delete('mapping-lines/:id')
  @HttpCode(204)
  deleteMappingLine(@Param('id', ParseIntPipe) id: number) {
    return this.eventsService.deleteMappingLine(id);
  }

  // NOTE: check src/modules/accounting/coa/controllers/coa.controller.ts
  // before wiring this in - if that module already serves
  // GET /accounting/chart-of-accounts, remove this route instead of
  // running two handlers on the same path.
  @Get('chart-of-accounts')
  listAccountsForDropdown(
    @Query('is_active', new ParseBoolPipe({ optional: true })) isActive?: boolean,
  ) {
    return this.eventsService.listAccountsForDropdown(isActive);
  }
}