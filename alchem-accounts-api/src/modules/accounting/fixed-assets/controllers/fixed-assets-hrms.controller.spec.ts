import { FixedAssetsHrmsController } from './fixed-assets-hrms.controller';

describe('FixedAssetsHrmsController', () => {
  it('resolves company by authenticated identity when the token has no numeric user key', async () => {
    const hrmsService = {
      getAssignedAssets: jest.fn().mockResolvedValue([]),
    };
    const companyService = {
      getCompanyKeyForUser: jest.fn().mockResolvedValue(null),
      getCompanyKeyForUserIdentity: jest.fn().mockResolvedValue('12'),
    };
    const controller = new FixedAssetsHrmsController(
      hrmsService as any,
      companyService as any,
    );

    await expect(
      controller.assignedAssets({
        user: { id: null, user_key: null, username: 'alice' },
      }),
    ).resolves.toEqual([]);

    expect(companyService.getCompanyKeyForUserIdentity).toHaveBeenCalledWith('alice');
    expect(hrmsService.getAssignedAssets).toHaveBeenCalledWith(12, {
      search: undefined,
      status: undefined,
    });
  });
});
