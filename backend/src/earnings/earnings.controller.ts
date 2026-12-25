import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/auth.guard';
import { EarningsService } from './earnings.service';

class WithdrawalDto {
  @IsString() amount!: string;
  @IsString() walletAddress!: string;
  @IsInt() chainId!: number;
}
class RuleDto {
  @IsInt() @Min(1) @Max(7) level!: number;
  @IsString() cycle!: string;
  @IsArray() layers!: unknown[];
  @IsObject() memberConditions!: Record<string, unknown>;
  @IsString() noQualificationPolicy!: string;
}
class ToggleRuleDto { @IsBoolean() enabled!: boolean; }
class BatchPreviewDto {
  @IsString() cycle!: string;
  @IsString() periodStart!: string;
  @IsString() periodEnd!: string;
}
class ReviewDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsString() note?: string;
}
class PaymentDto { @IsString() transactionHash!: string; }
class UpgradePreviewDto { @IsString() userNo!: string; @IsInt() @Min(2) @Max(7) targetLevel!: number; }
class GratitudePreviewDto { @IsString() dailyEarnings!: string; }
class RuleItemMappingDto {
  @IsString() triggerType!: string;
  @IsString() relationType!: string;
  @IsInt() @Min(0) @Max(7) sourceLevel!: number;
  @IsInt() @Min(0) @Max(7) receiverMinLevel!: number;
  @IsOptional() @IsInt() @Min(1) @Max(20) depth!: number | null;
  @IsBoolean() nearestOnly!: boolean;
}

@Controller('earnings')
@UseGuards(JwtAuthGuard)
export class EarningsController {
  constructor(private earnings: EarningsService) {}

  @Get('me') account(@Req() req: any) { return this.earnings.account(req.user.sub); }
  @Get('first-purchase-due') firstPurchaseDue(@Req() req: any) { return this.earnings.firstPurchaseDue(req.user.sub); }
  @Post('withdrawals') withdraw(@Req() req: any, @Body() dto: WithdrawalDto) { return this.earnings.requestWithdrawal(req.user.sub, dto.amount, dto.walletAddress, dto.chainId); }

  @Get('admin/rules') rules(@Req() req: any) { return this.earnings.listRules(req.user.sub); }
  @Get('admin/rule-items') ruleItems(@Req() req: any) { return this.earnings.listRuleItems(req.user.sub); }
  @Post('admin/upgrade-allocation/preview') upgradeAllocationPreview(@Req() req: any, @Body() dto: UpgradePreviewDto) { return this.earnings.previewUpgradeAllocation(req.user.sub, dto.userNo.trim(), dto.targetLevel); }
  @Get('admin/first-purchase/preview') firstPurchasePreview(@Req() req: any, @Query('userNo') userNo?: string) { return this.earnings.previewFirstPurchaseAllocation(req.user.sub, userNo?.trim()); }
  @Get('admin/ppt-level-counts') pptLevelCounts(@Req() req: any) { return this.earnings.pptLevelCounts(req.user.sub); }
  @Post('admin/gratitude/preview') gratitudePreview(@Req() req: any, @Body() dto: GratitudePreviewDto) { return this.earnings.previewGratitude(req.user.sub, dto.dailyEarnings); }
  @Patch('admin/rule-items/:id') mapRuleItem(@Req() req: any, @Param('id') id: string, @Body() dto: RuleItemMappingDto) { return this.earnings.mapRuleItem(req.user.sub, id, dto); }
  @Post('admin/rules') saveRule(@Req() req: any, @Body() dto: RuleDto) { return this.earnings.saveRule(req.user.sub, dto); }
  @Patch('admin/rules/:id') toggleRule(@Req() req: any, @Param('id') id: string, @Body() dto: ToggleRuleDto) { return this.earnings.updateRuleEnabled(req.user.sub, id, dto.enabled); }
  @Post('admin/batches/preview') batch(@Req() req: any, @Body() dto: BatchPreviewDto) { return this.earnings.previewBatch(req.user.sub, dto.cycle, dto.periodStart, dto.periodEnd); }
  @Get('admin/batches') batches(@Req() req: any) { return this.earnings.adminBatches(req.user.sub); }
  @Get('admin/accounts') accounts(@Req() req: any, @Query('userNo') userNo?: string) { return this.earnings.adminAccounts(req.user.sub, userNo?.trim()); }
  @Get('admin/audit') audit(@Req() req: any) { return this.earnings.adminAudit(req.user.sub); }
  @Get('admin/withdrawals') withdrawals(@Req() req: any, @Query('status') status?: string) { return this.earnings.adminWithdrawals(req.user.sub, status); }
  @Get('admin/fees') fees(@Req() req: any) { return this.earnings.adminFees(req.user.sub); }
  @Post('admin/withdrawals/:requestNo/review') review(@Req() req: any, @Param('requestNo') requestNo: string, @Body() dto: ReviewDto) { return this.earnings.reviewWithdrawal(req.user.sub, requestNo, dto.approve, dto.note); }
  @Post('admin/withdrawals/:requestNo/payment') payment(@Req() req: any, @Param('requestNo') requestNo: string, @Body() dto: PaymentDto) { return this.earnings.recordWithdrawalPayment(req.user.sub, requestNo, dto.transactionHash); }
}
