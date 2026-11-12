import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DocumentsService } from '../services/documents.service';
import { GetDocumentsQueryDto } from '../dto/get-documents-query.dto';
import { DocumentResponseDto } from '../dto/document-response.dto';

@ApiTags('Documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  @ApiOperation({
    summary: 'Get documents by invoice number or commercial invoice key',
  })
  @ApiOkResponse({ type: [DocumentResponseDto] })
  async getDocuments(@Query() query: GetDocumentsQueryDto): Promise<DocumentResponseDto[]> {
    return this.documentsService.getDocuments({
      transactionKey: query.transaction_key,
      waitingId: query.payment_waiting_id,
      paymentId: query.payment_id,
    });
  }
}