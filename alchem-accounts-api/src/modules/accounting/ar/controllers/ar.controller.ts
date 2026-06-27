import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Accounts Receivable')
@Controller('ar')
export class ARController {}