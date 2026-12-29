import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import {
  AnalyticsQueryDto,
  RevenueGraphQueryDto,
} from './dto/analytics-query.dto';
import { GraphFrequency } from 'src/common/utility/graph-frequency.util';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/decorators/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { ValidationPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('Analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPERADMIN, Role.MESSADMIN)
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('ledger-summary')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ledger-based revenue & pending payment summary',
    description:
      'Totals built from the customer↔mess billing ledger: totalRevenue (money actually ' +
      'received), totalCharged (total billed), pendingPayment (still owed), and ' +
      'advanceBalance (prepaid, not yet consumed). Unlike revenue/summary, this also ' +
      'captures wallet-settled registrations and daily-plan per-delivery charges.',
  })
  @ApiQuery({ name: 'startDate', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'endDate', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date1', required: false, description: 'Legacy start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date2', required: false, description: 'Legacy end date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'ownerId', required: false })
  async ledgerSummary(
    @Query(new ValidationPipe({ transform: true })) query: AnalyticsQueryDto,
  ) {
    const { restaurantId, ...rest } = query as any;
    const payload = { ...rest, messId: rest.messId || restaurantId };
    return this.service.ledgerSummary(payload);
  }

  @Get('revenue/summary')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revenue summary',
    description:
      'Returns total revenue and payment count for the given date range. Defaults to past 30 days if omitted.',
  })
  @ApiQuery({ name: 'startDate', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'endDate', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date1', required: false, description: 'Legacy start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date2', required: false, description: 'Legacy end date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'ownerId', required: false })
  @ApiQuery({ name: 'variationId', required: false })
  async revenueSummary(
    @Query(new ValidationPipe({ transform: true })) query: AnalyticsQueryDto,
  ) {
    // support restaurantId alias
    const { restaurantId, ...rest } = query as any;
    const payload = { ...rest, messId: rest.messId || restaurantId };
    return this.service.revenueSummary(payload);
  }

  @Get('revenue/graph')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revenue graph',
    description: 'Returns a date-bucketed revenue series for line charting. Defaults to past 30 days if omitted.',
  })
  @ApiQuery({ name: 'startDate', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'endDate', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date1', required: false, description: 'Legacy start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date2', required: false, description: 'Legacy end date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'ownerId', required: false })
  @ApiQuery({ name: 'variationId', required: false })
  @ApiQuery({ name: 'frequency', required: false, enum: GraphFrequency })
  async revenueGraph(
    @Query(new ValidationPipe({ transform: true }))
    query: RevenueGraphQueryDto,
  ) {
    const { restaurantId, ...rest } = query as any;
    const payload = { ...rest, messId: rest.messId || restaurantId };
    return this.service.revenueGraph(payload);
  }

  @Get('orders/graph')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Order statistics graph',
    description:
      'Returns a date-bucketed order count series for line charting. Defaults to past 30 days if omitted.',
  })
  @ApiQuery({ name: 'startDate', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'endDate', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date1', required: false, description: 'Legacy start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date2', required: false, description: 'Legacy end date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'ownerId', required: false })
  @ApiQuery({ name: 'variationId', required: false })
  async ordersGraph(
    @Query(new ValidationPipe({ transform: true })) query: AnalyticsQueryDto,
  ) {
    const { restaurantId, ...rest } = query as any;
    const payload = { ...rest, messId: rest.messId || restaurantId };
    return this.service.orderStatsGraph(payload);
  }

  @Get('delivery-agent/graph')
  @Roles(Role.DELIVERYAGENT, Role.SUPERADMIN, Role.MESSADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delivery agent graph',
    description:
      'Returns a date-bucketed delivery count series for a delivery agent dashboard. Defaults to past 30 days if omitted.',
  })
  @ApiQuery({ name: 'startDate', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'endDate', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date1', required: false, description: 'Legacy start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'date2', required: false, description: 'Legacy end date (YYYY-MM-DD)' })
  @ApiQuery({
    name: 'agentId',
    required: false,
    description: 'Delivery partner UUID or user UUID for admin views.',
  })
  async deliveryAgentGraph(
    @Query(new ValidationPipe({ transform: true })) query: AnalyticsQueryDto,
    @Req() req,
  ) {
    const { restaurantId, ...rest } = query as any;
    const payload = { ...rest, messId: rest.messId || restaurantId };

    // If requester is a delivery agent, use their user id to resolve partner profile
    if (req.user?.role === Role.DELIVERYAGENT) {
      payload.agentId = req.user.id;
    }

    return this.service.deliveryAgentGraph(payload);
  }
}
