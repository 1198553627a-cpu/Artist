import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('earnings_rules')
@Index(['level', 'version'], { unique: true })
export class EarningsRule {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'int' }) level!: number;
  @Column({ type: 'int' }) version!: number;
  @Column({ type: 'varchar', length: 16 }) cycle!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) layers!: unknown[];
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) memberConditions!: Record<string, unknown>;
  @Column({ type: 'varchar', length: 24, default: 'hold' }) noQualificationPolicy!: string;
  @Column({ type: 'boolean', default: false }) enabled!: boolean;
  @Column({ type: 'varchar', length: 80 }) updatedBy!: string;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('earnings_rule_items')
@Index(['sourceGroup', 'sortOrder'], { unique: true })
export class EarningsRuleItem {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'varchar', length: 24 }) sourceGroup!: string;
  @Column({ type: 'smallint' }) sortOrder!: number;
  @Column({ type: 'varchar', length: 160 }) sourceLabel!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) amount!: string;
  @Column({ type: 'varchar', length: 8, default: 'USDT' }) currency!: string;
  @Column({ type: 'varchar', length: 32, nullable: true }) triggerType!: string | null;
  @Column({ type: 'varchar', length: 16, nullable: true }) relationType!: string | null;
  @Column({ type: 'int', nullable: true }) sourceLevel!: number | null;
  @Column({ type: 'int', nullable: true }) receiverMinLevel!: number | null;
  @Column({ type: 'smallint', nullable: true }) depth!: number | null;
  @Column({ type: 'boolean', nullable: true }) nearestOnly!: boolean | null;
  @Column({ type: 'varchar', length: 24, default: 'unmapped' }) mappingStatus!: string;
  @Column({ type: 'boolean', default: false }) enabled!: boolean;
  @Column({ type: 'int', default: 1 }) version!: number;
  @Column({ type: 'varchar', length: 80, nullable: true }) updatedBy!: string | null;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('earnings_accounts')
export class EarningsAccount {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid', unique: true }) @Index() userId!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) pendingAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) availableAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) reviewAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) withdrawnAmount!: string;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('settlement_batches')
export class SettlementBatch {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true, length: 40 }) @Index() batchNo!: string;
  @Column({ type: 'varchar', length: 16 }) cycle!: string;
  @Column({ type: 'timestamp' }) periodStart!: Date;
  @Column({ type: 'timestamp' }) periodEnd!: Date;
  @Column({ type: 'varchar', length: 20, default: 'preview' }) status!: string;
  @Column({ type: 'int', default: 0 }) ruleVersionCount!: number;
  @Column({ type: 'int', default: 0 }) entryCount!: number;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) totalAmount!: string;
  @Column({ type: 'varchar', length: 80, nullable: true }) createdBy!: string | null;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('earnings_ledger')
@Index(['userId', 'createdAt'])
export class EarningsLedgerEntry {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) @Index() userId!: string;
  @Column({ type: 'uuid', nullable: true }) sourceUserId!: string | null;
  @Column({ type: 'uuid', nullable: true }) sourceOrderId!: string | null;
  @Column({ type: 'uuid', nullable: true }) batchId!: string | null;
  @Column({ type: 'smallint', nullable: true }) depth!: number | null;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) amount!: string;
  @Column({ type: 'varchar', length: 32 }) entryType!: string;
  @Column({ type: 'varchar', length: 24 }) status!: string;
  @Column({ type: 'int', nullable: true }) ruleVersion!: number | null;
  @Column({ type: 'varchar', length: 120, unique: true }) idempotencyKey!: string;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('withdrawal_requests')
@Index(['userId', 'createdAt'])
export class WithdrawalRequest {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true, length: 40 }) @Index() requestNo!: string;
  @Column({ type: 'uuid' }) @Index() userId!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) amount!: string;
  // 提现手续费（5%，归平台）：amount=申请毛额，feeAmount=手续费，netAmount=实际到账
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) feeAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8, default: '0' }) netAmount!: string;
  @Column({ type: 'varchar', length: 42 }) walletAddress!: string;
  @Column({ type: 'int', default: 56 }) chainId!: number;
  @Column({ type: 'varchar', length: 20, default: 'review' }) status!: string;
  @Column({ type: 'varchar', length: 80, nullable: true }) reviewedBy!: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) reviewNote!: string | null;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}

@Entity('withdrawal_payments')
export class WithdrawalPayment {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid', unique: true }) @Index() withdrawalId!: string;
  @Column({ type: 'varchar', length: 66, unique: true }) transactionHash!: string;
  @Column({ type: 'int' }) chainId!: number;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) amount!: string;
  @Column({ type: 'varchar', length: 80 }) recordedBy!: string;
  @Column({ type: 'varchar', length: 20, default: 'recorded' }) status!: string;
  @CreateDateColumn() createdAt!: Date;
}

// 平台手续费收入：提现付款确认后按笔记录 5% 手续费（归平台）
@Entity('platform_fee_incomes')
@Index(['createdAt'])
export class PlatformFeeIncome {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid', unique: true }) withdrawalId!: string;
  @Column({ type: 'varchar', length: 40, unique: true }) requestNo!: string;
  @Column({ type: 'uuid' }) userId!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) grossAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) feeAmount!: string;
  @Column({ type: 'numeric', precision: 30, scale: 8 }) netAmount!: string;
  @Column({ type: 'varchar', length: 42 }) walletAddress!: string;
  @Column({ type: 'varchar', length: 66, nullable: true }) transactionHash!: string | null;
  @CreateDateColumn() createdAt!: Date;
}

@Entity('admin_audit_logs')
@Index(['adminUserId', 'createdAt'])
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) adminUserId!: string;
  @Column({ type: 'varchar', length: 80 }) action!: string;
  @Column({ type: 'varchar', length: 80, nullable: true }) subjectId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) details!: Record<string, unknown>;
  @CreateDateColumn() createdAt!: Date;
}
