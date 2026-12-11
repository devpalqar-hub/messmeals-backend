import { Prisma } from '@prisma/client';
import { OpenMessService } from './open-mess.service';

describe('OpenMessService', () => {
  const makeMess = (plans: any[]) => ({
    id: 'mess-1',
    slug: 'test-mess',
    name: 'Test Mess',
    icon: null,
    address: 'Kochi',
    location: 'Ernakulam',
    zipcode: '682001',
    latitude: '9.9312',
    logitude: '76.2673',
    is_verified: true,
    isFeatured: false,
    is_active: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    images: [],
    foodTypes: [],
    plans,
    _count: {
      UserSubscriptions: 5,
      menus: 2,
      plans: plans.length,
      images: 0,
    },
  });

  const makeService = (messes: any[]) => {
    const prisma: any = {
      mess: {
        findMany: jest.fn().mockResolvedValue(messes),
      },
    };
    const geocoding: any = {};
    return new OpenMessService(prisma, geocoding);
  };

  it('returns startingPlanPrice and startingPlanType for lowest active effective price', async () => {
    const service = makeService([
      makeMess([
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(3200),
          minPrice: new Prisma.Decimal(2800),
          isDailyPlan: false,
          isMonthlyPlan: true,
        },
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(140),
          minPrice: new Prisma.Decimal(120),
          isDailyPlan: true,
          isMonthlyPlan: false,
        },
      ]),
    ]);

    const res = await service.findAll({});
    expect(res.data[0].startingPlanPrice).toBe(120);
    expect(res.data[0].startingPlanType).toBe('DAILY');
  });

  it('prefers effective minPrice over higher raw price and picks MONTHLY when cheapest', async () => {
    const service = makeService([
      makeMess([
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(2000),
          minPrice: new Prisma.Decimal(1500),
          isDailyPlan: false,
          isMonthlyPlan: true,
        },
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(1800),
          minPrice: null,
          isDailyPlan: true,
          isMonthlyPlan: false,
        },
      ]),
    ]);

    const res = await service.findAll({});
    expect(res.data[0].startingPlanPrice).toBe(1500);
    expect(res.data[0].startingPlanType).toBe('MONTHLY');
  });

  it('scopes startingPlanPrice and startingPlanType when planType filter is applied', async () => {
    const service = makeService([
      makeMess([
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(120),
          minPrice: null,
          isDailyPlan: true,
          isMonthlyPlan: false,
        },
        {
          isActive: true,
          deletedAt: null,
          price: new Prisma.Decimal(3000),
          minPrice: new Prisma.Decimal(2750),
          isDailyPlan: false,
          isMonthlyPlan: true,
        },
      ]),
    ]);

    const res = await service.findAll({ planType: 'MONTHLY' });
    expect(res.data[0].startingPlanPrice).toBe(2750);
    expect(res.data[0].startingPlanType).toBe('MONTHLY');
  });

  it('ignores inactive or soft-deleted plans and returns null starting fields', async () => {
    const service = makeService([
      makeMess([
        {
          isActive: false,
          deletedAt: null,
          price: new Prisma.Decimal(100),
          minPrice: null,
          isDailyPlan: true,
          isMonthlyPlan: false,
        },
        {
          isActive: true,
          deletedAt: new Date(),
          price: new Prisma.Decimal(1500),
          minPrice: null,
          isDailyPlan: false,
          isMonthlyPlan: true,
        },
      ]),
    ]);

    const res = await service.findAll({});
    expect(res.data[0].startingPlanPrice).toBeNull();
    expect(res.data[0].startingPlanType).toBeNull();
  });
});
