import { PartialType } from '@nestjs/mapped-types';
import { CreateMappingLineDto } from './create-mapping-line.dto';

export class UpdateMappingLineDto extends PartialType(CreateMappingLineDto) {}
