import { BadRequestException, Body, Controller, Get, Headers, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Express } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { UploadDocumentDto } from '../dto/upload-document.dto';
import { DocumentsService } from '../services/documents.service';
import { GetDocumentsQueryDto } from '../dto/get-documents-query.dto';
import { DocumentResponseDto } from '../dto/document-response.dto';

@ApiTags('Documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('document', {
      storage: memoryStorage(),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  @ApiOperation({
    summary: 'Upload a document through Accounts and store it on the Java/Tomcat server',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['documentCategory', 'document'],
      properties: {
        documentCategory: { type: 'string', example: 'SUPPLIER' },
        docTypeKey: { type: 'integer', example: 1 },
        transactionKey: { type: 'integer', example: 1250 },
        beneficiaryKey: { type: 'integer', example: 45 },
        rowId: { type: 'string', example: 'supplier-row-1' },
        document: { type: 'string', format: 'binary' },
      },
    },
  })
  async uploadDocument(
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File,
    @Headers('authorization') authorization?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Please attach a file using the document field.');
    }
    return this.documentsService.uploadDocumentToTomcat(dto, file, authorization);
  }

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