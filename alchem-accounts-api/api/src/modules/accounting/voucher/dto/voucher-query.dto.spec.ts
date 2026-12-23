import { plainToInstance } from 'class-transformer';
import { VoucherQueryDto } from './voucher-query.dto';

describe('VoucherQueryDto', () => {
  it('converts draft/posted status values into the is_posted boolean flag', () => {
    const draftDto = plainToInstance(VoucherQueryDto, { status: 'draft' });
    const postedDto = plainToInstance(VoucherQueryDto, { status: 'posted' });

    expect(draftDto.status).toBe('draft');
    expect(draftDto.is_posted).toBe(false);

    expect(postedDto.status).toBe('posted');
    expect(postedDto.is_posted).toBe(true);
  });

  it('preserves boolean values for is_posted query params', () => {
    const dto = plainToInstance(VoucherQueryDto, { is_posted: 'false' });

    expect(dto.is_posted).toBe(false);
  });
});
