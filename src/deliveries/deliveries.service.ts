import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { UpdateDeliveryAddressDto } from './dto/update-delivery-address.dto';
import { UpdateDeliverySequenceDto } from './dto/update-delivery-sequence.dto';
import {
  UpdateDeliveryOwnerStatusDto,
  UpdateDeliveryStatusDto,
} from './dto/update-delivery-status.dto';
import { UpdateVariationStatusDto } from './dto/update-variation-status.dto';
import {
  AssignDeliveryPartnerDto,
  AssignDeliveryPartnerPhs2Dto,
  AssignDeliveryPartnerToDeliveriesDto,
  ChangeSubscriptionPartnerDto,
} from './dto/assign-partner.dto';
import {
  DeliveryStatus,
  Role,
  ScheduleType,
  VariationStatus,
} from '@prisma/client';
import { TransactionsService } from 'src/transactions/transactions.service';
import { startOfDay, endOfDay } from 'date-fns';

type RequestUser = { id: string; role: Role };

@Injectable()
export class DeliveriesService {
  constructor(
    private prisma: PrismaService,
    private readonly transactionsService: TransactionsService,
  ) {}

  async create(dto: CreateDeliveryDto) {
    const delivery = await this.prisma.deliveries.create({
      data: {
        date: new Date(dto.date),
        status: dto.status,
        action: dto.action,
        customerId: dto.customerId,
        planId: dto.planId,
        messId: dto.messId,
        partnerId: dto.partnerId,
      },
      include: {
        customer: true,
        plan: true,
        partner: true,
      },
    });
    return delivery;
  }

  /**
   * Shared where-clause builder for the deliveries list — role-based visibility plus
   * status/date/messId/partnerId/variationId/search filters. Used by both findAll and
   * getSummary so the two stay in sync.
   */
  private buildDeliveriesWhere(
    query: {
      status?: DeliveryStatus;
      date?: string;
      startDate?: string;
      endDate?: string;
      fromDate?: string;
      toDate?: string;
      date1?: string;
      date2?: string;
      messId?: string;
      messIds?: string[];
      partnerId?: string;
      variationId?: string;
      search?: string;
      subscriptionId?: string;
    },
    user: {
      id: string;
      role: Role;
      customerProfileId?: string;
      deliveryPartnerProfileId?: string;
      messId?: string;
      messIds?: string[];
    },
  ) {
    const { status, date } = query;

    // Hide soft-deleted rows and individually cancelled days (isActive = false).
    const where: any = { deletedAt: null, isActive: true };

    /* ================= ROLE-BASED VISIBILITY ================= */

    if (user.role === Role.USER) {
      // User → only their deliveries
      where.customerId = user.customerProfileId ?? 'unauthorized';
    }

    if (user.role === Role.DELIVERYAGENT) {
      // Delivery agent → only assigned deliveries
      where.partnerId = user.deliveryPartnerProfileId ?? 'unauthorized';
    }

    if (user.role === Role.MESSADMIN) {
      // Mess admin → only their mess(es)
      if (user.messIds && user.messIds.length > 0) {
        where.messId = { in: user.messIds };
      } else if (user.messId) {
        where.messId = user.messId;
      } else {
        where.messId = 'unauthorized';
      }
    }

    // SUPERADMIN → no restriction

    /* ================= ADDITIONAL FILTERS ================= */

    if (status) {
      where.status = status;
    }

    const startStr = query.startDate || query.fromDate || query.date1;
    const endStr = query.endDate || query.toDate || query.date2;

    if (startStr || endStr) {
      const fromRaw = startStr ? new Date(startStr) : new Date(endStr!);
      const toRaw = endStr ? new Date(endStr) : new Date(startStr!);
      const from = startOfDay(fromRaw);
      const to = endOfDay(toRaw);

      where.date = {
        gte: from <= to ? from : to,
        lte: from <= to ? to : from,
      };
    } else if (date) {
      const selectedDate = new Date(date);
      const nextDate = new Date(selectedDate);
      nextDate.setDate(selectedDate.getDate() + 1);

      where.date = {
        gte: selectedDate,
        lt: nextDate,
      };
    }

    // Filter by delivery partner (allowed for SUPERADMIN and MESSADMIN)
    if (
      query.partnerId &&
      (user.role === Role.SUPERADMIN || user.role === Role.MESSADMIN)
    ) {
      where.partnerId = query.partnerId;
    }

    // Filter by mess (allowed for SUPERADMIN only)
    if (query.messId && user.role === Role.SUPERADMIN) {
      where.messId = query.messId;
    }

    // Filter by variation: only deliveries that have this variation
    if (query.variationId) {
      where.deliveryVariations = { some: { variationId: query.variationId } };
    }

    // Search by customer name/phone
    if (query.search && query.search.trim()) {
      where.customer = {
        user: {
          OR: [
            { name: { contains: query.search.trim() } },
            { phone: { contains: query.search.trim() } },
          ],
        },
      };
    }

    if (query.subscriptionId) {
      where.subscriptionId = query.subscriptionId;
    }

    return where;
  }

  async findAll(
    query: {
      page?: number | string;
      limit?: number | string;
      status?: DeliveryStatus;
      date?: string;
      startDate?: string;
      endDate?: string;
      fromDate?: string;
      toDate?: string;
      date1?: string;
      date2?: string;
      messId?: string;
      messIds?: string[];
      partnerId?: string;
      variationId?: string;
      search?: string;
      subscriptionId?: string;
    },
    user: {
      id: string;
      role: Role;
      customerProfileId?: string;
      deliveryPartnerProfileId?: string;
      messId?: string;
      messIds?: string[];
    },
  ) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 100;
    const skip = (page - 1) * limit;

    const { status, date } = query;

    const where = this.buildDeliveriesWhere(query, user);

    /* ================= QUERY ================= */

    const [deliveries, totalCount] = await this.prisma.$transaction([
      this.prisma.deliveries.findMany({
        where,
        include: {
          customer: {
            include: {
              user: {
                select: { id: true, name: true, phone: true, email: true },
              },
            },
          },
          mess: { select: { id: true, name: true } },
          plan: {
            select: {
              id: true,
              planName: true,
              price: true,
              Variation: {
                select: {
                  id: true,
                  title: true,
                  description: true,
                  isActive: true,
                },
              },
            },
          },
          partner: {
            include: {
              user: {
                select: { id: true, name: true, phone: true, email: true },
              },
            },
          },
          deliveryVariations: {
            include: {
              variation: {
                select: { id: true, title: true, description: true },
              },
            },
          },
        },
        orderBy: [
          { partnerId: 'asc' },
          { sequence: 'asc' },
          { UserSubscriptions: { deliveryPriority: 'asc' } },
          { date: 'desc' },
        ],
        skip,
        take: limit,
      }),

      this.prisma.deliveries.count({ where }),
    ]);

    /* ================= RESPONSE (UNCHANGED) ================= */

    return {
      message: 'Deliveries fetched successfully',
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      filters: {
        status: status || 'ALL',
        date: date || null,
        startDate: query.startDate || query.fromDate || query.date1 || null,
        endDate: query.endDate || query.toDate || query.date2 || null,
        variationId: query.variationId || null,
        messId: user.role === Role.SUPERADMIN ? query.messId || null : null,
        partnerId:
          user.role === Role.SUPERADMIN || user.role === Role.MESSADMIN
            ? query.partnerId || null
            : null,
        search: query.search || null,
        subscriptionId: query.subscriptionId || null,
      },
      data: deliveries,
    };
  }

  /**
   * Summary counts (total / pending / delivered / cancelled) for the same filter set
   * findAll accepts, scoped by the same role-based visibility. Used to power a page
   * header summary without paginating through the whole list.
   */
  async getSummary(
    query: {
      status?: DeliveryStatus;
      date?: string;
      startDate?: string;
      endDate?: string;
      fromDate?: string;
      toDate?: string;
      date1?: string;
      date2?: string;
      messId?: string;
      messIds?: string[];
      partnerId?: string;
      variationId?: string;
      search?: string;
      subscriptionId?: string;
    },
    user: {
      id: string;
      role: Role;
      customerProfileId?: string;
      deliveryPartnerProfileId?: string;
      messId?: string;
      messIds?: string[];
    },
  ) {
    const where = this.buildDeliveriesWhere(query, user);

    const [totalDeliveries, pendingCount, deliveredCount, cancelledCount] =
      await this.prisma.$transaction([
        this.prisma.deliveries.count({ where }),
        this.prisma.deliveries.count({
          where: { ...where, status: DeliveryStatus.PENDING },
        }),
        this.prisma.deliveries.count({
          where: {
            ...where,
            status: {
              in: [DeliveryStatus.DELIVERED, DeliveryStatus.COMPLETED],
            },
          },
        }),
        this.prisma.deliveries.count({
          where: { ...where, status: DeliveryStatus.CANCELLED },
        }),
      ]);

    return {
      message: 'Delivery summary fetched successfully',
      totalDeliveries,
      pendingCount,
      deliveredCount,
      cancelledCount,
      filters: {
        status: query.status || 'ALL',
        date: query.date || null,
        startDate: query.startDate || query.fromDate || query.date1 || null,
        endDate: query.endDate || query.toDate || query.date2 || null,
        variationId: query.variationId || null,
        search: query.search || null,
      },
    };
  }

  /**
   * Lists deliveries flattened one row per variation — a delivery with 3 variations
   * (e.g. Breakfast/Lunch/Dinner) is returned as 3 separate rows, each carrying its own
   * VariationStatus, so a mess admin / partner / superadmin can filter and page through
   * individual meals rather than whole-day deliveries. Scoped for MESSADMIN (own mess(es))
   * and DELIVERYAGENT (own assigned deliveries); SUPERADMIN sees everything and may filter
   * by any mess/partner.
   */
  async findAllVariations(
    query: {
      page?: number | string;
      limit?: number | string;
      status?: VariationStatus;
      date?: string;
      startDate?: string;
      endDate?: string;
      fromDate?: string;
      toDate?: string;
      date1?: string;
      date2?: string;
      messId?: string;
      partnerId?: string;
      variationId?: string;
      subscriptionId?: string;
    },
    user: {
      id: string;
      role: Role;
      deliveryPartnerProfileId?: string;
      messId?: string;
      messIds?: string[];
    },
  ) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = { deletedAt: null };

    // Variation (meal) level filters — scope which DeliveryVariation rows are returned.
    if (query.status) {
      where.status = query.status;
    }
    if (query.variationId) {
      where.variationId = query.variationId;
    }

    // Delivery (day) level filters, joined via the parent delivery.
    const deliveryWhere: any = { deletedAt: null, isActive: true };

    if (user.role === Role.DELIVERYAGENT) {
      deliveryWhere.partnerId = user.deliveryPartnerProfileId ?? 'unauthorized';
    }

    if (user.role === Role.MESSADMIN) {
      if (user.messIds && user.messIds.length > 0) {
        deliveryWhere.messId = { in: user.messIds };
      } else if (user.messId) {
        deliveryWhere.messId = user.messId;
      } else {
        deliveryWhere.messId = 'unauthorized';
      }
    }

    // SUPERADMIN → no role-based restriction, may filter by any mess/partner below.

    if (query.messId && user.role === Role.SUPERADMIN) {
      deliveryWhere.messId = query.messId;
    }

    if (
      query.partnerId &&
      (user.role === Role.SUPERADMIN || user.role === Role.MESSADMIN)
    ) {
      deliveryWhere.partnerId = query.partnerId;
    }

    const startStr = query.startDate || query.fromDate || query.date1;
    const endStr = query.endDate || query.toDate || query.date2;

    if (startStr || endStr) {
      const fromRaw = startStr ? new Date(startStr) : new Date(endStr!);
      const toRaw = endStr ? new Date(endStr) : new Date(startStr!);
      const from = startOfDay(fromRaw);
      const to = endOfDay(toRaw);

      deliveryWhere.date = {
        gte: from <= to ? from : to,
        lte: from <= to ? to : from,
      };
    } else if (query.date) {
      const selectedDate = new Date(query.date);
      const nextDate = new Date(selectedDate);
      nextDate.setDate(selectedDate.getDate() + 1);
      deliveryWhere.date = { gte: selectedDate, lt: nextDate };
    }

    if (query.subscriptionId) {
      deliveryWhere.subscriptionId = query.subscriptionId;
    }

    where.delivery = deliveryWhere;

    const [rows, totalCount] = await this.prisma.$transaction([
      this.prisma.deliveryVariation.findMany({
        where,
        include: {
          variation: {
            select: { id: true, title: true, description: true },
          },
          delivery: {
            select: {
              id: true,
              date: true,
              status: true,
              sequence: true,
              subscriptionId: true,
              customer: {
                select: {
                  id: true,
                  user: {
                    select: { id: true, name: true, phone: true, email: true },
                  },
                },
              },
              mess: { select: { id: true, name: true } },
              partner: {
                select: {
                  id: true,
                  user: {
                    select: { id: true, name: true, phone: true, email: true },
                  },
                },
              },
              plan: { select: { id: true, planName: true } },
              UserSubscriptions: {
                select: {
                  UserAddress: {
                    select: {
                      id: true,
                      name: true,
                      street: true,
                      townOrcity: true,
                      country: true,
                      postcode: true,
                      landmark: true,
                      latitudeLogitude: true,
                      locationLink: true,
                      phone: true,
                      email: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ delivery: { date: 'desc' } }, { createdAt: 'asc' }],
        skip,
        take: limit,
      }),

      this.prisma.deliveryVariation.count({ where }),
    ]);

    const data = rows.map((row) => ({
      id: row.id,
      status: row.status,
      variation: row.variation,
      deliveryId: row.delivery.id,
      date: row.delivery.date,
      deliveryStatus: row.delivery.status,
      sequence: row.delivery.sequence,
      subscriptionId: row.delivery.subscriptionId,
      mess: row.delivery.mess,
      partner: row.delivery.partner,
      customer: row.delivery.customer,
      plan: row.delivery.plan,
      address: row.delivery.UserSubscriptions?.UserAddress ?? null,
    }));

    return {
      message: 'Delivery variations fetched successfully',
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      filters: {
        status: query.status || 'ALL',
        date: query.date || null,
        startDate: query.startDate || query.fromDate || query.date1 || null,
        endDate: query.endDate || query.toDate || query.date2 || null,
        variationId: query.variationId || null,
        messId: user.role === Role.SUPERADMIN ? query.messId || null : null,
        partnerId:
          user.role === Role.SUPERADMIN || user.role === Role.MESSADMIN
            ? query.partnerId || null
            : null,
        subscriptionId: query.subscriptionId || null,
      },
      data,
    };
  }

  /**
   * Updates only the latitude/longitude (and optionally the map location link) of the
   * UserAddress linked to a delivery's subscription. Scoped to the requesting customer —
   * only the owner of the delivery may update it, and only that one address row is touched.
   */
  async updateDeliveryAddressLocation(
    deliveryId: string,
    customerProfileId: string,
    dto: UpdateDeliveryAddressDto,
  ) {
    const delivery = await this.prisma.deliveries.findUnique({
      where: { id: deliveryId },
      select: {
        id: true,
        customerId: true,
        UserSubscriptions: { select: { userAddressId: true } },
      },
    });

    if (!delivery) {
      throw new NotFoundException('Delivery not found');
    }

    if (delivery.customerId !== customerProfileId) {
      throw new ForbiddenException(
        'You are not authorized to update the address for this delivery',
      );
    }

    const userAddressId = delivery.UserSubscriptions?.userAddressId;

    if (!userAddressId) {
      throw new BadRequestException(
        'No address is linked to this delivery',
      );
    }

    const updatedAddress = await this.prisma.userAddress.update({
      where: { id: userAddressId },
      data: {
        latitudeLogitude: `${dto.latitude},${dto.longitude}`,
        ...(dto.locationLink !== undefined && {
          locationLink: dto.locationLink,
        }),
      },
    });

    return updatedAddress;
  }

  /**
   * Cancels a delivery (the whole day's food for that customer). Only allowed for
   * MESSADMIN (of the owning mess) / SUPERADMIN, only for today-or-future dates, and
   * only while the delivery hasn't already reached a terminal/cancelled state.
   * Individual DeliveryVariation rows are left untouched.
   */
  async cancelDelivery(
    id: string,
    requestingUserId: string,
    requestingRole: Role,
  ) {
    const delivery = await this.prisma.deliveries.findUnique({
      where: { id },
      include: { mess: { include: { messAdmins: true } } },
    });
    if (!delivery) throw new NotFoundException('Delivery not found');

    if (requestingRole !== Role.SUPERADMIN) {
      const isMessAdmin = delivery.mess?.messAdmins?.some(
        (a) => a.userId === requestingUserId,
      );
      if (!isMessAdmin) {
        throw new BadRequestException(
          'You are not an admin of the mess this delivery belongs to',
        );
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const deliveryDate = new Date(delivery.date);
    deliveryDate.setHours(0, 0, 0, 0);

    if (deliveryDate < today) {
      throw new BadRequestException('Cannot cancel a delivery for a past date');
    }

    const finalStatuses: DeliveryStatus[] = [
      DeliveryStatus.DELIVERED,
      DeliveryStatus.COMPLETED,
      DeliveryStatus.CANCELLED,
    ];
    if (delivery.status && finalStatuses.includes(delivery.status)) {
      throw new BadRequestException(
        `Delivery is already ${delivery.status.toLowerCase()} and cannot be cancelled`,
      );
    }

    return this.prisma.deliveries.update({
      where: { id },
      data: { status: DeliveryStatus.CANCELLED },
      include: {
        plan: {
          select: {
            id: true,
            planName: true,
            Variation: { select: { id: true, title: true, description: true } },
          },
        },
        partner: {
          include: { user: { select: { id: true, name: true, phone: true } } },
        },
        deliveryVariations: {
          include: {
            variation: { select: { id: true, title: true, description: true } },
          },
        },
      },
    });
  }

  async findOne(id: string) {
    const delivery = await this.prisma.deliveries.findUnique({
      where: { id },
      include: {
        customer: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                is_verified: true,
                is_active: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            addresses: true,
            Wallet: true,
          },
        },
        plan: {
          include: {
            images: true,
            Variation: true,
          },
        },
        partner: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                is_verified: true,
                is_active: true,
                role: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
        mess: {
          include: {
            images: true,
            foodTypes: true,
            tags: true,
            District: true,
            categories: true,
          },
        },
        deliveryVariations: {
          include: {
            variation: {
              select: {
                id: true,
                title: true,
                description: true,
                isActive: true,
              },
            },
          },
        },
      },
    });
    if (!delivery) throw new NotFoundException('Delivery not found');
    return delivery;
  }

  async update(id: string, dto: UpdateDeliveryDto) {
    const existing = await this.prisma.deliveries.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Delivery not found');

    return this.prisma.deliveries.update({
      where: { id },
      data: {
        ...dto,
        date: dto.date ? new Date(dto.date) : existing.date,
      },
      include: {
        customer: true,
        plan: true,
        partner: true,
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.deliveries.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Delivery not found');

    return this.prisma.deliveries.delete({ where: { id } });
  }

  async updateStatus(id: string, updatestatusdto: UpdateDeliveryStatusDto) {
    const existing = await this.prisma.deliveries.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Delivery not found');
    return this.prisma.deliveries.update({
      where: { id },
      data: { status: updatestatusdto.status },
      include: {
        plan: {
          select: {
            id: true,
            planName: true,
            Variation: { select: { id: true, title: true, description: true } },
          },
        },
        partner: {
          include: { user: { select: { id: true, name: true, phone: true } } },
        },
        deliveryVariations: {
          include: {
            variation: { select: { id: true, title: true, description: true } },
          },
        },
      },
    });
  }

  /**
   * Update the status of one variation within a delivery.
   * Accessible by MESSADMIN (own mess) and DELIVERYAGENT (assigned to the delivery).
   */
  async updateVariationStatus(
    deliveryId: string,
    variationId: string,
    dto: UpdateVariationStatusDto,
    requestingUserId: string,
  ) {
    // Find the DeliveryVariation record
    const dv = await this.prisma.deliveryVariation.findUnique({
      where: { deliveryId_variationId: { deliveryId, variationId } },
      include: {
        delivery: {
          include: {
            mess: { include: { messAdmins: true } },
            partner: { include: { user: { select: { id: true } } } },
            plan: { select: { price: true, minPrice: true, isDailyPlan: true } },
            UserSubscriptions: {
              select: { totalPrice: true, discountedPrice: true },
            },
          },
        },
      },
    });
    if (!dv) throw new NotFoundException('Delivery variation not found');

    const delivery = dv.delivery;

    // Check access: must be mess admin of this delivery's mess, OR the assigned partner
    const isMessAdmin = delivery.mess?.messAdmins?.some(
      (a) => a.userId === requestingUserId,
    );
    const isAssignedPartner = delivery.partner?.user?.id === requestingUserId;

    if (!isMessAdmin && !isAssignedPartner) {
      throw new BadRequestException(
        'You do not have permission to update this delivery variation',
      );
    }

    const updatedDv = await this.prisma.deliveryVariation.update({
      where: { deliveryId_variationId: { deliveryId, variationId } },
      data: { status: dto.status },
      include: {
        variation: { select: { id: true, title: true, description: true } },
      },
    });

    // ── Auto-complete delivery when all variations are in a terminal state ──
    // Fetch all variation statuses for this delivery after the update
    const allVariations = await this.prisma.deliveryVariation.findMany({
      where: { deliveryId },
      select: { status: true },
    });

    const terminalStatuses: VariationStatus[] = [
      VariationStatus.DELIVERED,
      VariationStatus.COMPLETED,
      VariationStatus.UNDELIVERED,
      VariationStatus.CANCELLED,
    ];
    const allTerminal =
      allVariations.length > 0 &&
      allVariations.every((v) => terminalStatuses.includes(v.status));

    if (allTerminal) {
      // Determine the aggregate delivery status:
      // • CANCELLED if every single variation was individually cancelled (nothing left to deliver)
      // • COMPLETED if at least one variation is DELIVERED or COMPLETED
      // • UNDELIVERED otherwise
      const allCancelled = allVariations.every(
        (v) => v.status === VariationStatus.CANCELLED,
      );
      const hasDelivered = allVariations.some(
        (v) =>
          v.status === VariationStatus.DELIVERED ||
          v.status === VariationStatus.COMPLETED,
      );
      const newDeliveryStatus = allCancelled
        ? DeliveryStatus.CANCELLED
        : hasDelivered
          ? DeliveryStatus.COMPLETED
          : DeliveryStatus.UNDELIVERED;

      await this.prisma.deliveries.update({
        where: { id: deliveryId },
        data: { status: newDeliveryStatus },
      });

      // Billing ledger: a daily plan is only ever charged once a delivery's variations
      // are all complete and the day counts as successfully delivered — never upfront.
      // Monthly plans are charged in full at subscription creation and are deliberately
      // untouched here (per-day completion/cancellation never changes what's owed).
      if (
        newDeliveryStatus === DeliveryStatus.COMPLETED &&
        delivery.plan?.isDailyPlan
      ) {
        try {
          // Charge the plan's selling price (minPrice, falling back to the cost
          // price when no selling price is set — same basis used at subscription
          // creation/renewal) scaled by the subscription's own discount ratio
          // (discountedPrice / totalPrice), so a discount applied at registration
          // is actually reflected per delivery.
          const subscription = delivery.UserSubscriptions;
          const subscriptionTotalPrice = Number(subscription?.totalPrice ?? 0);
          const discountRatio =
            subscription && subscriptionTotalPrice > 0
              ? Number(subscription.discountedPrice) / subscriptionTotalPrice
              : 1;
          const unitPrice = Number(delivery.plan.minPrice ?? delivery.plan.price);

          await this.transactionsService.chargeDailyDeliveryCompleted({
            deliveryId,
            subscriptionId: delivery.subscriptionId,
            customerProfileId: delivery.customerId,
            messId: delivery.messId,
            amount: unitPrice * discountRatio,
          });
        } catch (err) {
          console.error(
            'Failed to record ledger transaction for completed delivery:',
            err,
          );
        }
      }
    }

    return updatedDv;
  }

  /**
   * PATCH /deliveries/:id/owner-status
   * Mess admin / superadmin can mark a delivery as COMPLETED or UNDELIVERED.
   */
  async updateOwnerStatus(
    id: string,
    dto: UpdateDeliveryOwnerStatusDto,
    requestingUserId: string,
  ) {
    const delivery = await this.prisma.deliveries.findUnique({
      where: { id },
      include: { mess: { include: { messAdmins: true } } },
    });
    if (!delivery) throw new NotFoundException('Delivery not found');

    // Verify the requesting user is an admin of this mess
    const isMessAdmin = delivery.mess?.messAdmins?.some(
      (a) => a.userId === requestingUserId,
    );
    if (!isMessAdmin) {
      // SUPERADMIN bypass is handled at the controller (role guard)
      // If not a mess admin of this mess, reject
      throw new BadRequestException(
        'You are not an admin of the mess this delivery belongs to',
      );
    }

    return this.prisma.deliveries.update({
      where: { id },
      data: { status: dto.status },
      include: {
        plan: {
          select: {
            id: true,
            planName: true,
            Variation: { select: { id: true, title: true, description: true } },
          },
        },
        partner: {
          include: { user: { select: { id: true, name: true, phone: true } } },
        },
      },
    });
  }

  async updatePartner(
    id: string,
    updatestatusdto: AssignDeliveryPartnerDto,
    user: RequestUser,
  ) {
    const { partnerId } = updatestatusdto; // must be DeliveryPartnerProfile.id

    const delivery = await this.prisma.deliveries.findFirst({
      where: { id, deletedAt: null, ...this.managedBy(user) },
    });
    if (!delivery) {
      throw new NotFoundException('Delivery not found');
    }
    if (delivery.status && delivery.status !== DeliveryStatus.PENDING) {
      throw new BadRequestException(
        `Cannot change the partner of a ${delivery.status.toLowerCase()} delivery`,
      );
    }

    await this.requirePartnerForMess(partnerId, delivery.messId);
    await this.moveDeliveries([id], partnerId);

    return this.prisma.deliveries.findUnique({
      where: { id },
      include: {
        partner: {
          include: { user: true }, // optional: to fetch partner name/email
        },
      },
    });
  }

  async createDeliveriesForDate(inputDate: Date) {
    // Normalize date to midnight (avoid time mismatches)
    const dateOnly = new Date(inputDate);
    dateOnly.setHours(0, 0, 0, 0);

    // 1️⃣ Get all active subscriptions where the date falls within start_date and end_date
    const activeSubscriptions = await this.prisma.userSubscriptions.findMany({
      where: {
        is_active: true,
        start_date: { lte: dateOnly },
        end_date: { gte: dateOnly },
      },
      include: {
        CustomerProfile: true,
        plan: true,
        DeliveryPartnerProfile: true,
      },
    });

    if (activeSubscriptions.length === 0) {
      return {
        message: 'No active subscriptions found for this date',
        createdCount: 0,
      };
    }

    // ✅ Explicitly define array type for Prisma createMany input
    const deliveriesToCreate: {
      date: Date;
      status: DeliveryStatus;
      customerId: string;
      planId: string;
      messId: string;
      subscriptionId: string;
      partnerId?: string | null;
    }[] = [];

    // 2️⃣ Filter out subscriptions that already have a delivery on that date
    for (const sub of activeSubscriptions) {
      const existingDelivery = await this.prisma.deliveries.findFirst({
        where: {
          date: dateOnly,
          customerId: sub.customerProfileId!,
          planId: sub.planId!,
        },
      });

      if (!existingDelivery) {
        deliveriesToCreate.push({
          date: dateOnly,
          status: DeliveryStatus.PENDING,
          customerId: sub.customerProfileId!,
          planId: sub.planId!,
          subscriptionId: sub.id,
          partnerId: sub.deliveryPartnerProfileId || null,
          messId: sub.messId,
        });
      }
    }

    // 3️⃣ Create deliveries, then create their variation rows
    if (deliveriesToCreate.length > 0) {
      // Create deliveries individually (to get IDs back for variation linking)
      const createdDeliveries = await this.prisma.$transaction(
        deliveriesToCreate.map((data) =>
          this.prisma.deliveries.create({
            data,
            select: { id: true, planId: true },
          }),
        ),
      );

      // Group by planId, then create DeliveryVariation rows per plan
      const planIds = [...new Set(createdDeliveries.map((d) => d.planId))];
      for (const pid of planIds) {
        const idsForPlan = createdDeliveries
          .filter((d) => d.planId === pid)
          .map((d) => d.id);
        await this.createDeliveryVariationsByIds(pid, idsForPlan);
      }
    }

    return {
      message: `Deliveries created for ${deliveriesToCreate.length} subscriptions on ${dateOnly.toDateString()}`,
      createdCount: deliveriesToCreate.length,
    };
  }

  async PartnerRecentDeliveries(agentId: string, limit = 5, messId?: string) {
    try {
      if (!agentId) {
        throw new BadRequestException('Agent ID is required');
      }

      const agent = await this.prisma.deliveryPartnerProfile.findUnique({
        where: { id: agentId },
      });

      if (!agent) {
        throw new BadRequestException('Agent not found');
      }

      if (agent.messId !== messId) {
        throw new BadRequestException(
          'Agent does not belong to the specified mess',
        );
      }

      // 1️⃣ Build dynamic filter
      const whereClause: any = {
        partnerId: agentId,
        status: DeliveryStatus.DELIVERED,
      };

      // If messId provided, filter deliveries by that mess
      if (messId) {
        whereClause.plan = { messId }; // since plan is related to mess
      }

      // 2️⃣ Fetch recent completed deliveries
      const deliveries = await this.prisma.deliveries.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: {
          id: true,
          date: true,
          status: true,
          createdAt: true,
          plan: true,
          deliveryVariations: {
            include: {
              variation: {
                select: { id: true, title: true, description: true },
              },
            },
          },
        },
      });

      return {
        message: 'Recent deliveries fetched successfully',
        count: deliveries.length,
        data: deliveries,
      };
    } catch (error) {
      console.error('Error fetching recent deliveries:', error);
      throw new InternalServerErrorException(
        'Failed to fetch recent deliveries',
      );
    }
  }

  async CustomerRecentDeliveries(
    customerId: string,
    limit = 5,
    messId?: string,
  ) {
    try {
      if (!customerId) {
        throw new BadRequestException('Customer ID is required');
      }
      const customer = await this.prisma.customerProfile.findUnique({
        where: { id: customerId },
      });

      if (!customer) {
        throw new BadRequestException('customer not found');
      }

      // 1️⃣ Build dynamic filter
      const whereClause: any = {
        customerId,
        status: DeliveryStatus.DELIVERED,
      };

      if (messId) {
        whereClause.plan = { messId }; // filter deliveries whose plan belongs to that mess
      }

      // 2️⃣ Fetch recent completed deliveries
      const deliveries = await this.prisma.deliveries.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: {
          id: true,
          date: true,
          status: true,
          createdAt: true,
          plan: true,
          deliveryVariations: {
            include: {
              variation: {
                select: { id: true, title: true, description: true },
              },
            },
          },
        },
      });

      return {
        message: 'Recent deliveries fetched successfully',
        count: deliveries.length,
        data: deliveries,
      };
    } catch (error) {
      console.error('Error fetching recent deliveries:', error);
      throw new InternalServerErrorException(
        'Failed to fetch recent deliveries',
      );
    }
  }

  /** Restricts a query to the messes this user administers (SUPERADMIN: all). */
  private managedBy(user: RequestUser) {
    return user.role === Role.SUPERADMIN
      ? {}
      : { mess: { messAdmins: { some: { userId: user.id } } } };
  }

  private async requirePartnerForMess(partnerId: string, messId: string) {
    const partner = await this.prisma.deliveryPartnerProfile.findUnique({
      where: { id: partnerId },
    });
    if (!partner) {
      throw new NotFoundException('Delivery partner not found');
    }
    if (partner.messId !== messId) {
      throw new BadRequestException(
        "Delivery partner does not belong to the subscription's mess",
      );
    }
    return partner;
  }

  /**
   * Hands deliveries to a partner. The previous partner's manual ordering is
   * meaningless on the new route, so it is cleared for rows that change hands.
   */
  private async moveDeliveries(deliveryIds: string[], partnerId: string) {
    if (deliveryIds.length === 0) return 0;

    const changing = await this.prisma.deliveries.findMany({
      where: {
        id: { in: deliveryIds },
        OR: [{ partnerId: null }, { partnerId: { not: partnerId } }],
      },
      select: { id: true },
    });
    const ids = changing.map((d) => d.id);
    if (ids.length === 0) return 0;

    const [, result] = await this.prisma.$transaction([
      this.prisma.deliveryAssignment.deleteMany({
        where: { deliveryId: { in: ids } },
      }),
      this.prisma.deliveries.updateMany({
        where: { id: { in: ids } },
        data: { partnerId, sequence: 0 },
      }),
    ]);
    return result.count;
  }

  /** Ids of a subscription's still-pending deliveries from today onwards. */
  private async upcomingPendingDeliveryIds(subscription: {
    id: string;
    customerProfileId: string | null;
    planId: string;
    messId: string;
  }) {
    const rows = await this.prisma.deliveries.findMany({
      where: {
        AND: [
          {
            OR: [
              { subscriptionId: subscription.id },
              // Rows generated by create-by-date before it stored subscriptionId.
              ...(subscription.customerProfileId
                ? [
                    {
                      subscriptionId: null,
                      customerId: subscription.customerProfileId,
                      planId: subscription.planId,
                      messId: subscription.messId,
                    },
                  ]
                : []),
            ],
          },
          { OR: [{ status: DeliveryStatus.PENDING }, { status: null }] },
        ],
        date: { gte: startOfDay(new Date()) },
        deletedAt: null,
        isActive: true,
      },
      select: { id: true },
    });
    return rows.map((d) => d.id);
  }

  /**
   * Creates the delivery rows from today to end_date for a subscription that has
   * none at all. Never used to fill gaps: pause and cancellation move or remove
   * rows on purpose.
   */
  private async generateUpcomingDeliveries(
    subscription: {
      id: string;
      customerProfileId: string | null;
      planId: string;
      messId: string;
      start_date: Date;
      end_date: Date | null;
      scheduleType: ScheduleType;
      selectedDays: unknown;
    },
    partnerId: string,
  ) {
    if (!subscription.customerProfileId) return 0;
    if (!subscription.end_date) {
      throw new BadRequestException('Subscription end_date is missing');
    }

    const weekdayMap = [
      'SUNDAY',
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
    ];
    const selectedDays = Array.isArray(subscription.selectedDays)
      ? subscription.selectedDays.map((d) => String(d).toUpperCase())
      : [];

    const today = startOfDay(new Date());
    const currentDate = new Date(subscription.start_date);
    const dates: Date[] = [];
    while (currentDate <= subscription.end_date) {
      const runsToday =
        subscription.scheduleType === ScheduleType.EVERYDAY ||
        selectedDays.includes(weekdayMap[currentDate.getDay()]);
      if (currentDate >= today && runsToday) {
        dates.push(new Date(currentDate));
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    if (dates.length === 0) return 0;

    await this.prisma.deliveries.createMany({
      data: dates.map((date) => ({
        date,
        customerId: subscription.customerProfileId!,
        planId: subscription.planId,
        subscriptionId: subscription.id,
        status: DeliveryStatus.PENDING,
        partnerId,
        messId: subscription.messId,
      })),
    });

    const created = await this.prisma.deliveries.findMany({
      where: { subscriptionId: subscription.id },
      select: { id: true },
    });
    await this.createDeliveryVariationsByIds(
      subscription.planId,
      created.map((d) => d.id),
    );
    return dates.length;
  }

  // Phase 2 updation.
  //This is for Mess Admin to Assign Delivery partner to plan user have purchased.
  async AssignPartner(dto: AssignDeliveryPartnerPhs2Dto, user: RequestUser) {
    const { subscptnId, partnerId } = dto;

    const subscptn = await this.prisma.userSubscriptions.findFirst({
      where: { id: subscptnId, deletedAt: null, ...this.managedBy(user) },
      include: {
        mess: true,
        plan: true,
      },
    });
    if (!subscptn) {
      throw new NotFoundException('Subscription not found');
    }
    if (!subscptn.is_active) {
      throw new BadRequestException('Subscription is not active');
    }
    await this.requirePartnerForMess(partnerId, subscptn.messId);

    await this.prisma.userSubscriptions.update({
      where: { id: subscptn.id },
      data: { deliveryPartnerProfileId: partnerId },
    });

    // Bookings normally create their deliveries up front, so assigning a partner
    // moves those rows. Rows are only generated when the subscription has none.
    const existingCount = await this.prisma.deliveries.count({
      where: { subscriptionId: subscptn.id },
    });
    const ids = await this.upcomingPendingDeliveryIds(subscptn);
    const reassigned = await this.moveDeliveries(ids, partnerId);
    const created =
      existingCount === 0 && ids.length === 0
        ? await this.generateUpcomingDeliveries(subscptn, partnerId)
        : 0;

    return {
      message: 'Delivery partner assigned successfully',
      data: {
        subscptn: { ...subscptn, deliveryPartnerProfileId: partnerId },
        deliveriesCreated: created,
        deliveriesReassigned: reassigned,
      },
    };
  }

  async assignPartnerToDeliveries(
    dto: AssignDeliveryPartnerToDeliveriesDto,
    user: RequestUser,
  ) {
    const { partnerId, deliveryIds, subscriptionId, fromDate, toDate } = dto;

    // Without a target this would move every delivery of every managed mess.
    if (!deliveryIds?.length && !subscriptionId) {
      throw new BadRequestException(
        'Provide either deliveryIds or subscriptionId',
      );
    }

    const where: any = {
      ...this.managedBy(user),
      deletedAt: null,
      isActive: true,
      OR: [{ status: DeliveryStatus.PENDING }, { status: null }],
    };

    if (deliveryIds?.length) {
      where.id = { in: deliveryIds };
    }

    if (subscriptionId) {
      where.subscriptionId = subscriptionId;
    }

    // A subscription-wide reassignment must not rewrite past days.
    const from = fromDate
      ? new Date(fromDate)
      : deliveryIds?.length
        ? undefined
        : startOfDay(new Date());
    if (from || toDate) {
      where.date = {
        ...(from && { gte: from }),
        ...(toDate && { lte: endOfDay(new Date(toDate)) }),
      };
    }

    const deliveries = await this.prisma.deliveries.findMany({
      where,
      select: { id: true, messId: true },
    });

    if (!deliveries.length) {
      throw new NotFoundException('No pending deliveries found for reassignment');
    }

    for (const messId of new Set(deliveries.map((d) => d.messId))) {
      await this.requirePartnerForMess(partnerId, messId);
    }

    const totalUpdated = await this.moveDeliveries(
      deliveries.map((d) => d.id),
      partnerId,
    );

    return {
      message: 'Delivery partner reassigned successfully',
      data: {
        totalUpdated,
        partnerId,
      },
    };
  }

  /**
   * Mess admin: list the subscriptions currently assigned to a given delivery partner.
   */
  async listPartnerSubscriptions(
    partnerId: string,
    user: RequestUser,
    page: number = 1,
    limit: number = 20,
  ) {
    page = Math.max(1, Number(page) || 1);
    limit = Math.min(100, Math.max(1, Number(limit) || 20));
    const partner = await this.prisma.deliveryPartnerProfile.findUnique({
      where: { id: partnerId },
    });
    if (!partner) {
      throw new NotFoundException('Delivery partner not found');
    }

    const where = {
      deliveryPartnerProfileId: partnerId,
      deletedAt: null,
      is_active: true,
      OR: [{ end_date: null }, { end_date: { gte: startOfDay(new Date()) } }],
      ...this.managedBy(user),
    };
    const total = await this.prisma.userSubscriptions.count({ where });
    const subscriptions = await this.prisma.userSubscriptions.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      include: {
        plan: {
          select: { id: true, planName: true, price: true, minPrice: true },
        },
        CustomerProfile: {
          include: {
            user: { select: { id: true, name: true, phone: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return {
      message: 'Assigned subscriptions fetched successfully',
      count: subscriptions.length,
      data: subscriptions,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Mess admin: change the delivery partner assigned to an existing subscription/plan.
   * Updates the subscription's own deliveryPartnerProfileId (so any newly generated
   * deliveries default to the new partner) and moves only this subscription's
   * still-PENDING deliveries from today onwards — past and finished deliveries keep
   * their original partner so delivery history stays accurate.
   */
  async changeSubscriptionPartner(
    dto: ChangeSubscriptionPartnerDto,
    user: RequestUser,
  ) {
    const { subscriptionId, partnerId } = dto;

    const subscription = await this.prisma.userSubscriptions.findFirst({
      where: { id: subscriptionId, deletedAt: null, ...this.managedBy(user) },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    await this.requirePartnerForMess(partnerId, subscription.messId);
    if (subscription.deliveryPartnerProfileId === partnerId) {
      throw new BadRequestException(
        'Subscription is already assigned to this delivery partner',
      );
    }

    await this.prisma.userSubscriptions.update({
      where: { id: subscriptionId },
      data: { deliveryPartnerProfileId: partnerId },
    });

    const reassigned = await this.moveDeliveries(
      await this.upcomingPendingDeliveryIds(subscription),
      partnerId,
    );

    return {
      message: 'Delivery partner changed successfully for subscription',
      data: {
        subscriptionId,
        newPartnerId: partnerId,
        pendingDeliveriesReassigned: reassigned,
      },
    };
  }

  /**
   * Private helper: given a planId and a list of delivery IDs,
   * fetch the plan's active variations and create one DeliveryVariation
   * row per delivery x variation (skipping any duplicates).
   */
  private async createDeliveryVariationsByIds(
    planId: string,
    deliveryIds: string[],
  ): Promise<void> {
    if (deliveryIds.length === 0) return;

    const plan = await this.prisma.plans.findUnique({
      where: { id: planId },
      select: {
        Variation: {
          where: { isActive: true },
          select: { id: true },
        },
      },
    });
    const variationIds = plan?.Variation?.map((v) => v.id) ?? [];
    if (variationIds.length === 0) return;

    const records = deliveryIds.flatMap((did) =>
      variationIds.map((vid) => ({
        deliveryId: did,
        variationId: vid,
        status: VariationStatus.PENDING,
      })),
    );

    await this.prisma.deliveryVariation.createMany({
      data: records,
      skipDuplicates: true,
    });
  }

  /**
   * Analytics: variation delivery counts grouped by variation, plan, and date.
   * Access: SUPERADMIN (any mess) | MESSADMIN (own mess only).
   */
  async getVariationDeliveryCounts(
    query: {
      messId: string;
      fromDate: string;
      toDate: string;
      planId?: string;
      status?: VariationStatus;
    },
    user: { id: string; role: Role; messId?: string },
  ) {
    const { messId, fromDate, toDate, planId, status } = query;

    // ── Access control ─────────────────────────────────────────────────────
    if (user.role === Role.MESSADMIN && user.messId !== messId) {
      throw new BadRequestException('You do not have access to this mess');
    }

    // ── Normalise date range ───────────────────────────────────────────────
    const from = new Date(fromDate);
    from.setHours(0, 0, 0, 0);

    const to = new Date(toDate);
    to.setHours(23, 59, 59, 999);

    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      throw new BadRequestException(
        'Invalid fromDate or toDate. Expected YYYY-MM-DD',
      );
    }
    if (from > to) {
      throw new BadRequestException(
        'fromDate must be before or equal to toDate',
      );
    }

    // ── Fetch DeliveryVariation rows with all needed joins ─────────────────
    const rows = await this.prisma.deliveryVariation.findMany({
      where: {
        ...(status && { status }),
        delivery: {
          messId,
          date: { gte: from, lte: to },
          ...(planId && { planId }),
        },
      },
      select: {
        id: true,
        status: true,
        variationId: true,
        variation: { select: { id: true, title: true } },
        delivery: {
          select: {
            id: true,
            date: true,
            planId: true,
            plan: { select: { id: true, planName: true } },
          },
        },
      },
      orderBy: { delivery: { date: 'asc' } },
    });

    // ── Helper: blank status bucket ────────────────────────────────────────
    const blankStatus = (): Record<VariationStatus, number> => ({
      PENDING: 0,
      DELIVERED: 0,
      COMPLETED: 0,
      UNDELIVERED: 0,
      CANCELLED: 0,
    });

    const dateStr = (d: Date) => d.toISOString().split('T')[0];

    // ── Build byVariation ─────────────────────────────────────────────────
    const varMap = new Map<
      string,
      {
        variationId: string;
        variationTitle: string;
        totalCount: number;
        byStatus: Record<VariationStatus, number>;
        planMap: Map<
          string,
          {
            planId: string;
            planName: string;
            count: number;
            byStatus: Record<VariationStatus, number>;
          }
        >;
        dateMap: Map<
          string,
          {
            date: string;
            count: number;
            byStatus: Record<VariationStatus, number>;
          }
        >;
      }
    >();

    // ── Build byPlan ──────────────────────────────────────────────────────
    const planMap = new Map<
      string,
      {
        planId: string;
        planName: string;
        totalDeliveries: number;
        varMap: Map<
          string,
          { variationId: string; variationTitle: string; count: number }
        >;
      }
    >();

    // ── Build byDate ──────────────────────────────────────────────────────
    const dateMap = new Map<
      string,
      {
        date: string;
        totalDeliveries: number;
        varMap: Map<
          string,
          { variationId: string; variationTitle: string; count: number }
        >;
      }
    >();

    // Track distinct delivery IDs for summary totals
    const allDeliveryIds = new Set<string>();

    for (const row of rows) {
      const vid = row.variationId;
      const vtitle = row.variation.title;
      const pid = row.delivery.planId;
      const pname = row.delivery.plan.planName;
      const dkey = dateStr(row.delivery.date);
      const st = row.status as VariationStatus;

      allDeliveryIds.add(row.delivery.id);

      // ── byVariation ────────────────────────────────────────────────────
      if (!varMap.has(vid)) {
        varMap.set(vid, {
          variationId: vid,
          variationTitle: vtitle,
          totalCount: 0,
          byStatus: blankStatus(),
          planMap: new Map(),
          dateMap: new Map(),
        });
      }
      const ve = varMap.get(vid)!;
      ve.totalCount++;
      ve.byStatus[st]++;

      // variation → plan breakdown
      if (!ve.planMap.has(pid)) {
        ve.planMap.set(pid, {
          planId: pid,
          planName: pname,
          count: 0,
          byStatus: blankStatus(),
        });
      }
      const vpe = ve.planMap.get(pid)!;
      vpe.count++;
      vpe.byStatus[st]++;

      // variation → date breakdown
      if (!ve.dateMap.has(dkey)) {
        ve.dateMap.set(dkey, { date: dkey, count: 0, byStatus: blankStatus() });
      }
      const vde = ve.dateMap.get(dkey)!;
      vde.count++;
      vde.byStatus[st]++;

      // ── byPlan ─────────────────────────────────────────────────────────
      if (!planMap.has(pid)) {
        planMap.set(pid, {
          planId: pid,
          planName: pname,
          totalDeliveries: 0,
          varMap: new Map(),
        });
      }
      const pe = planMap.get(pid)!;
      pe.totalDeliveries++;
      if (!pe.varMap.has(vid)) {
        pe.varMap.set(vid, {
          variationId: vid,
          variationTitle: vtitle,
          count: 0,
        });
      }
      pe.varMap.get(vid)!.count++;

      // ── byDate ─────────────────────────────────────────────────────────
      if (!dateMap.has(dkey)) {
        dateMap.set(dkey, {
          date: dkey,
          totalDeliveries: 0,
          varMap: new Map(),
        });
      }
      const de = dateMap.get(dkey)!;
      de.totalDeliveries++;
      if (!de.varMap.has(vid)) {
        de.varMap.set(vid, {
          variationId: vid,
          variationTitle: vtitle,
          count: 0,
        });
      }
      de.varMap.get(vid)!.count++;
    }

    // ── Serialise ─────────────────────────────────────────────────────────
    const byVariation = [...varMap.values()].map((v) => ({
      variationId: v.variationId,
      variationTitle: v.variationTitle,
      totalCount: v.totalCount,
      byStatus: v.byStatus,
      byPlan: [...v.planMap.values()],
      byDate: [...v.dateMap.values()].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    }));

    const byPlan = [...planMap.values()].map((p) => ({
      planId: p.planId,
      planName: p.planName,
      totalDeliveries: p.totalDeliveries,
      variations: [...p.varMap.values()],
    }));

    const byDate = [...dateMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, d]) => ({
        date: d.date,
        totalDeliveries: d.totalDeliveries,
        variations: [...d.varMap.values()],
      }));

    return {
      messId,
      fromDate,
      toDate,
      filters: {
        planId: planId ?? null,
        status: status ?? null,
      },
      summary: {
        totalDeliveries: allDeliveryIds.size,
        totalVariationDeliveries: rows.length,
      },
      byVariation,
      byPlan,
      byDate,
    };
  }

  async updatePartnerDeliverySequences(
    partnerId: string,
    dto: UpdateDeliverySequenceDto,
    user: RequestUser,
  ) {
    const partner = await this.prisma.deliveryPartnerProfile.findFirst({
      where: { id: partnerId, ...this.managedBy(user) },
    });
    if (!partner) {
      throw new NotFoundException('Delivery partner not found');
    }

    const ids = [...new Set(dto.deliveries.map((d) => d.delivery_id))];
    const valid = await this.prisma.deliveries.count({
      where: { id: { in: ids }, messId: partner.messId, deletedAt: null },
    });
    if (valid !== ids.length) {
      throw new BadRequestException(
        "Some deliveries were not found in this delivery partner's mess",
      );
    }

    await this.prisma.$transaction(
      dto.deliveries.flatMap(({ delivery_id, new_sequence }) => [
        this.prisma.deliveryAssignment.upsert({
          where: { deliveryId: delivery_id },
          update: {
            deliveryPartnerId: partnerId,
            sequence: new_sequence,
          },
          create: {
            deliveryPartnerId: partnerId,
            deliveryId: delivery_id,
            sequence: new_sequence,
          },
        }),
        this.prisma.deliveries.update({
          where: { id: delivery_id },
          data: { partnerId, sequence: new_sequence },
        }),
      ]),
    );

    return { message: 'Sequence updated successfully' };
  }
}
