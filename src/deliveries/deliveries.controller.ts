import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  DefaultValuePipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DeliveriesService } from './deliveries.service';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { UpdateDeliveryAddressDto } from './dto/update-delivery-address.dto';
import { UpdateDeliverySequenceDto } from './dto/update-delivery-sequence.dto';
import {
  UpdateDeliveryStatusDto,
  UpdateDeliveryOwnerStatusDto,
} from './dto/update-delivery-status.dto';
import { UpdateVariationStatusDto } from './dto/update-variation-status.dto';
import {
  AssignDeliveryPartnerDto,
  AssignDeliveryPartnerPhs2Dto,
  AssignDeliveryPartnerToDeliveriesDto,
  ChangeSubscriptionPartnerDto,
} from './dto/assign-partner.dto';
import { DeliveryStatus, Role, VariationStatus } from '@prisma/client';
import { VariationCountQueryDto } from './dto/variation-count-query.dto';
import { ListDeliveryVariationsQueryDto } from './dto/list-delivery-variations-query.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/decorators/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('Deliveries')
@ApiBearerAuth()
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  // ✅ POST - Create Delivery
  @ApiOperation({
    summary: 'Create delivery',
    description: 'Creates a new delivery record.',
  })
  @ApiResponse({ status: 201, description: 'Delivery created successfully.' })
  @Post()
  create(@Body() dto: CreateDeliveryDto) {
    return this.deliveriesService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DELIVERYAGENT, Role.MESSADMIN, Role.SUPERADMIN, Role.USER)
  @ApiOperation({
    summary: 'List deliveries',
    description:
      'Returns deliveries with filters. Each delivery includes its variation statuses (e.g. Breakfast, Lunch, Dinner).',
  })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({
    name: 'date',
    required: false,
    description: 'Filter by exact date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Filter deliveries starting from date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description: 'Filter deliveries up to date (YYYY-MM-DD)',
  })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'partnerId', required: false })
  @ApiQuery({
    name: 'variationId',
    required: false,
    description:
      'Filter deliveries that include this variation (e.g. Breakfast variation ID)',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by customer name or phone',
  })
  @ApiQuery({
    name: 'subscriptionId',
    required: false,
    description: 'Filter by subscription ID',
  })
  @Get()
  findAll(
    @Req() req: any,
    @Query('page') page?: number | string,
    @Query('limit') limit?: number | string,
    @Query('status') status?: DeliveryStatus,
    @Query('date') date?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('messId') messId?: string,
    @Query('partnerId') partnerId?: string,
    @Query('variationId') variationId?: string,
    @Query('search') search?: string,
    @Query('subscriptionId') subscriptionId?: string,
  ) {
    return this.deliveriesService.findAll(
      {
        page,
        limit,
        status,
        date,
        startDate,
        endDate,
        messId,
        partnerId,
        variationId,
        search,
        subscriptionId,
      },
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DELIVERYAGENT, Role.MESSADMIN, Role.SUPERADMIN, Role.USER)
  @ApiOperation({
    summary: 'Delivery summary counts',
    description:
      'Returns total/pending/delivered/cancelled counts for the same filters findAll accepts, scoped by the same role-based visibility. Useful for a page header summary without paginating the whole list.',
  })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({
    name: 'date',
    required: false,
    description: 'Filter by exact date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Filter deliveries starting from date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description: 'Filter deliveries up to date (YYYY-MM-DD)',
  })
  @ApiQuery({ name: 'messId', required: false })
  @ApiQuery({ name: 'partnerId', required: false })
  @ApiQuery({ name: 'variationId', required: false })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by customer name or phone',
  })
  @ApiQuery({ name: 'subscriptionId', required: false })
  @Get('summary')
  getSummary(
    @Req() req: any,
    @Query('status') status?: DeliveryStatus,
    @Query('date') date?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('messId') messId?: string,
    @Query('partnerId') partnerId?: string,
    @Query('variationId') variationId?: string,
    @Query('search') search?: string,
    @Query('subscriptionId') subscriptionId?: string,
  ) {
    return this.deliveriesService.getSummary(
      {
        status,
        date,
        startDate,
        endDate,
        messId,
        partnerId,
        variationId,
        search,
        subscriptionId,
      },
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DELIVERYAGENT, Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'List delivery variations (flattened)',
    description:
      'Lists deliveries flattened one row per variation — a delivery with 3 variations ' +
      '(e.g. Breakfast/Lunch/Dinner) is returned as 3 separate, independently paginatable rows, ' +
      'each with its own variation status. Scoped by role: DELIVERYAGENT (partner) sees only their ' +
      "assigned deliveries' variations, MESSADMIN sees only their mess(es), SUPERADMIN sees everything " +
      'and may filter by any mess or partner.',
  })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Variation status filter (PENDING/DELIVERED/COMPLETED/UNDELIVERED/CANCELLED)',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description: 'Filter by exact delivery date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Filter delivery variations starting from date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description: 'Filter delivery variations up to date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'messId',
    required: false,
    description: 'Mess filter (SUPERADMIN only)',
  })
  @ApiQuery({
    name: 'partnerId',
    required: false,
    description: 'Delivery partner filter (SUPERADMIN / MESSADMIN)',
  })
  @ApiQuery({
    name: 'variationId',
    required: false,
    description: 'Variation filter — e.g. only Breakfast rows',
  })
  @ApiQuery({
    name: 'subscriptionId',
    required: false,
    description: 'Subscription filter',
  })
  @Get('variations')
  findAllVariations(
    @Req() req: any,
    @Query() query: ListDeliveryVariationsQueryDto,
  ) {
    return this.deliveriesService.findAllVariations(query, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.USER)
  @ApiOperation({
    summary: "Update a delivery's address location",
    description:
      "Updates only the latitude/longitude (and optionally the map location link) of the " +
      "address linked to this delivery's subscription. Only the customer who owns the " +
      'delivery may update it, and only that one address row is changed — no other address ' +
      'fields (street, postcode, etc.) are touched.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @Patch(':id/update-address')
  updateDeliveryAddress(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDeliveryAddressDto,
    @Req() req: any,
  ) {
    return this.deliveriesService.updateDeliveryAddressLocation(
      id,
      req.user.customerProfileId,
      dto,
    );
  }

  // ✅ GET by ID
  @ApiOperation({
    summary: 'Get delivery by id',
    description: 'Fetches a delivery by UUID.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.deliveriesService.findOne(id);
  }

  // ✅ PATCH - Update
  @ApiOperation({
    summary: 'Update delivery',
    description: 'Updates an existing delivery by UUID.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDeliveryDto,
  ) {
    return this.deliveriesService.update(id, dto);
  }

  // ✅ DELETE
  @ApiOperation({
    summary: 'Delete delivery',
    description: 'Deletes a delivery by UUID.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @Delete(':id')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.deliveriesService.remove(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN, Role.DELIVERYAGENT)
  @ApiOperation({
    summary: 'Update delivery status',
    description: 'Updates the status of a delivery by UUID.',
  })
  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() updatestatusdto: UpdateDeliveryStatusDto,
  ) {
    return this.deliveriesService.updateStatus(id, updatestatusdto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Bulk update delivery sequence numbers for a partner',
    description:
      'Allows admins to sort deliveries in a specific order for a given delivery partner.',
  })
  @Patch('delivery-sequence/:partnerId')
  updatePartnerSequence(
    @Param('partnerId') partnerId: string,
    @Body() dto: UpdateDeliverySequenceDto,
    @Req() req: any,
  ) {
    return this.deliveriesService.updatePartnerDeliverySequences(
      partnerId,
      dto,
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Owner: mark delivery COMPLETED or UNDELIVERED',
    description:
      'Allows mess admin or superadmin to set the final outcome of a delivery. ' +
      'Status must be COMPLETED or UNDELIVERED. ' +
      'Mess admins can only update deliveries belonging to their mess.',
  })
  @Patch(':id/owner-status')
  updateOwnerStatus(
    @Param('id') id: string,
    @Body() dto: UpdateDeliveryOwnerStatusDto,
    @Req() req,
  ) {
    // SUPERADMIN bypasses the mess-admin check by passing a flag
    if (req.user?.role === Role.SUPERADMIN) {
      return this.deliveriesService.updateStatus(id, { status: dto.status });
    }
    return this.deliveriesService.updateOwnerStatus(id, dto, req.user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Cancel a delivery',
    description:
      "Cancels the whole delivery (that day's food) for a customer. Only allowed for today-or-future " +
      "dates, and only while the delivery hasn't already reached a terminal state (DELIVERED / COMPLETED " +
      '/ already CANCELLED). Mess admins can only cancel deliveries belonging to their mess. Individual ' +
      'variation (meal) statuses are left unchanged.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @Patch(':id/cancel')
  cancelDelivery(@Param('id') id: string, @Req() req) {
    return this.deliveriesService.cancelDelivery(
      id,
      req.user.id,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN, Role.DELIVERYAGENT)
  @ApiOperation({
    summary: 'Update a single variation status within a delivery',
    description:
      'Allows mess admin or the assigned delivery partner to update the status of one variation ' +
      '(e.g. Breakfast, Lunch, Dinner) within a delivery, including cancelling just that one meal ' +
      "(status = CANCELLED) without cancelling the rest of the day's delivery. " +
      'Valid statuses: PENDING, DELIVERED, COMPLETED, UNDELIVERED, CANCELLED. ' +
      'If every variation on a delivery ends up CANCELLED, the parent delivery is automatically marked CANCELLED too.',
  })
  @ApiParam({ name: 'id', description: 'Delivery UUID' })
  @ApiParam({
    name: 'variationId',
    description: 'Variation UUID (e.g. Breakfast variation ID)',
  })
  @Patch(':id/variations/:variationId/status')
  updateVariationStatus(
    @Param('id') id: string,
    @Param('variationId') variationId: string,
    @Body() dto: UpdateVariationStatusDto,
    @Req() req,
  ) {
    return this.deliveriesService.updateVariationStatus(
      id,
      variationId,
      dto,
      req.user.id,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Update delivery partner',
    description: 'Updates the assigned delivery partner for a delivery.',
  })
  @Patch(':id/partner')
  updatePartner(
    @Param('id') id: string,
    @Body() updatestatusdto: AssignDeliveryPartnerDto,
    @Req() req,
  ) {
    return this.deliveriesService.updatePartner(id, updatestatusdto, req.user);
  }

  @ApiOperation({
    summary: 'Create deliveries for a date',
    description: 'Generates deliveries for a provided date.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        date: { type: 'string', example: '2026-05-07' },
      },
      required: ['date'],
    },
  })
  @Post('create-by-date')
  async createDeliveries(@Body('date') date: string) {
    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      throw new Error('Invalid date format');
    }
    return this.deliveriesService.createDeliveriesForDate(parsedDate);
  }

  @ApiOperation({
    summary: 'Get recent partner deliveries',
    description: 'Returns the recent deliveries for a partner.',
  })
  @ApiParam({ name: 'id', description: 'Partner UUID' })
  @Get('recent-deliveries-partner/:id')
  async getRecentDeliveries(
    @Param('id', new ParseUUIDPipe()) customerId: string,
    @Query('messId') messId?: string,
    @Query('limit') limit?: number,
  ) {
    return this.deliveriesService.PartnerRecentDeliveries(
      customerId,
      limit,
      messId,
    );
  }

  @ApiOperation({
    summary: 'Get recent customer deliveries',
    description: 'Returns the recent deliveries for a customer.',
  })
  @ApiParam({ name: 'id', description: 'Customer UUID' })
  @Get('recent-deliveries-customer/:id')
  async CustomerRecentDeliveries(
    @Param('id', new ParseUUIDPipe()) customerId: string,
    @Query('messId') messId?: string,
    @Query('limit') limit?: number,
  ) {
    return this.deliveriesService.CustomerRecentDeliveries(
      customerId,
      limit,
      messId,
    );
  }

  // phase 2 api.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Assign partner to subscription',
    description: 'Assigns a delivery partner to a subscription.',
  })
  @Patch('assign/partner/subscription')
  AssignPartner(
    @Body() dto: AssignDeliveryPartnerPhs2Dto,
    @Req() req,
  ) {
    return this.deliveriesService.AssignPartner(dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Assign partner to deliveries',
    description: 'Assigns a delivery partner to deliveries.',
  })
  @Patch('assign/partner/deliveries')
  assignPartnerToDeliveries(
    @Body() dto: AssignDeliveryPartnerToDeliveriesDto,
    @Req() req,
  ) {
    return this.deliveriesService.assignPartnerToDeliveries(dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'List subscriptions assigned to a delivery partner',
    description:
      "Returns the requesting mess admin's subscriptions currently assigned " +
      'to the given delivery partner.',
  })
  @ApiParam({ name: 'partnerId', description: 'Delivery partner UUID' })
  @Get('partner/:partnerId/subscriptions')
  @ApiQuery({ name: 'page', required: false, description: 'Page number (default 1)' })
  @ApiQuery({ name: 'limit', required: false, description: 'Items per page (default 20, max 100)' })
  listPartnerSubscriptions(
    @Param('partnerId') partnerId: string,
    @Req() req,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.deliveriesService.listPartnerSubscriptions(
      partnerId,
      req.user,
      page,
      limit,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MESSADMIN, Role.SUPERADMIN)
  @ApiOperation({
    summary: 'Change delivery partner for a subscription',
    description:
      "Reassigns an existing subscription's delivery partner. Updates the " +
      "subscription's own partner (so future deliveries default to the new " +
      "partner) and moves this subscription's still-PENDING deliveries over " +
      'to the new partner — deliveries already completed/delivered/cancelled ' +
      'keep their original partner.',
  })
  @Patch('change/partner/subscription')
  changeSubscriptionPartner(
    @Body() dto: ChangeSubscriptionPartnerDto,
    @Req() req,
  ) {
    return this.deliveriesService.changeSubscriptionPartner(
      dto,
      req.user,
    );
  }

  // ─── Analytics ─────────────────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.MESSADMIN)
  @ApiOperation({
    summary: 'Variation delivery count analytics',
    description:
      'Returns delivery counts per variation (e.g. Breakfast / Lunch / Dinner) ' +
      'for a given mess and date range, grouped three ways:\n' +
      '• **byVariation** — total count per variation, with per-plan and per-date breakdowns\n' +
      '• **byPlan** — total deliveries per plan with per-variation breakdown\n' +
      '• **byDate** — daily totals with per-variation breakdown\n\n' +
      'Each group includes a **byStatus** breakdown (PENDING / DELIVERED / COMPLETED / UNDELIVERED).\n\n' +
      'MESSADMIN can only query their own mess. SUPERADMIN can query any mess.',
  })
  @ApiQuery({
    name: 'messId',
    required: true,
    description: 'Mess UUID to scope analytics',
  })
  @ApiQuery({
    name: 'fromDate',
    required: true,
    description: 'Start date inclusive (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'toDate',
    required: true,
    description: 'End date inclusive (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'planId',
    required: false,
    description: 'Optional: narrow to a specific plan UUID',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: VariationStatus,
    description: 'Optional: filter by variation delivery status',
  })
  @Get('analytics/variation-counts')
  getVariationDeliveryCounts(
    @Req() req: any,
    @Query() query: VariationCountQueryDto,
  ) {
    return this.deliveriesService.getVariationDeliveryCounts(query, req.user);
  }
}
