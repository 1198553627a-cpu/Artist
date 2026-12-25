import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { User } from '../entities/user.entity';
import { EarningsRule, EarningsRuleItem, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalPayment, WithdrawalRequest, AdminAuditLog, PlatformFeeIncome } from '../entities/earnings.entity';
import { EarningsController } from './earnings.controller';
import { EarningsService } from './earnings.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, EarningsRule, EarningsRuleItem, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalPayment, WithdrawalRequest, AdminAuditLog, PlatformFeeIncome]), ConfigModule, JwtModule.registerAsync({
    imports: [ConfigModule], inject: [ConfigService],
    useFactory: (cfg: ConfigService) => ({ secret: cfg.get<string>('auth.jwtSecret'), signOptions: { expiresIn: cfg.get<number>('auth.jwtTtlSeconds') + 's' } }),
  })],
  controllers: [EarningsController], providers: [EarningsService],
})
export class EarningsModule {}
