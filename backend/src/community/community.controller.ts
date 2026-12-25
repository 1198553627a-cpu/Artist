import { Controller, Get, Req, Query, UseGuards, Post, Body, Param } from '@nestjs/common';
import { IsInt, Min, Max, IsString } from 'class-validator';
import { CommunityService } from './community.service';
import { JwtAuthGuard } from '../auth/auth.guard';

class PurchaseOrderDto {
  @IsInt()
  @Min(1)
  @Max(7)
  targetLevel!: number;
}

class SubmitPurchaseTransactionDto {
  @IsString()
  transactionHash!: string;
}

@Controller('community')
@UseGuards(JwtAuthGuard)
export class CommunityController {
  constructor(private community: CommunityService) {}

  @Get('admin/relations')
  async adminRelations(@Req() req: any, @Query('userNo') userNo?: string) {
    await this.community.assertAdmin(req.user.sub);
    return this.community.adminSearch(userNo?.trim());
  }

  @Get('admin/me')
  adminMe(@Req() req: any) { return this.community.assertAdmin(req.user.sub); }

  @Get('admin/overview')
  async adminOverview(@Req() req: any) {
    await this.community.assertAdmin(req.user.sub);
    return this.community.adminOverview();
  }

  @Get('admin/orders')
  async adminOrders(@Req() req: any, @Query('userNo') userNo?: string, @Query('transactionHash') transactionHash?: string) {
    await this.community.assertAdmin(req.user.sub);
    return this.community.adminOrders(userNo?.trim(), transactionHash?.trim());
  }

  @Post('admin/backfill-allocations')
  async backfillAllocations(@Req() req: any) {
    await this.community.assertAdmin(req.user.sub);
    return this.community.backfillAllocationCredits();
  }

  // 我的邀请关系（上级、A/B 位、邀请码）
  @Get('me')
  me(@Req() req: any) {
    return this.community.me(req.user.sub);
  }

  // 二二社区树；传 userId 看该成员的下级，不传看全局根
  @Get('tree')
  tree(@Req() req: any, @Query('userId') userId?: string) {
    // 未传 userId 时以当前用户为根，前端可点成员再看其下级
    return this.community.tree(userId || req.user.sub);
  }

  // 社区统计（真实关系计算）
  @Get('stats')
  stats(@Req() req: any, @Query('userId') userId?: string) {
    return this.community.stats(userId || req.user.sub);
  }

  // 充值收款信息（只读展示，不自动入账）
  @Get('deposit-config')
  depositConfig() {
    return this.community.depositConfig();
  }

  @Get('qualification')
  qualification(@Req() req: any) {
    return this.community.qualification(req.user.sub);
  }

  @Post('purchase-orders')
  createPurchaseOrder(@Req() req: any, @Body() dto: PurchaseOrderDto) {
    return this.community.createPurchaseOrder(req.user.sub, dto.targetLevel);
  }

  @Post('purchase-orders/:orderNo/transaction')
  submitPurchaseTransaction(@Req() req: any, @Param('orderNo') orderNo: string, @Body() dto: SubmitPurchaseTransactionDto) {
    return this.community.submitPurchaseTransaction(req.user.sub, orderNo, dto.transactionHash);
  }

  @Get('purchase-orders/latest')
  latestPurchaseOrder(@Req() req: any) {
    return this.community.latestPurchaseOrder(req.user.sub);
  }

  @Get('purchase-orders')
  purchaseOrderHistory(@Req() req: any) {
    return this.community.purchaseOrderHistory(req.user.sub);
  }
}
