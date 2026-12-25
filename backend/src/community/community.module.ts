import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { User } from '../entities/user.entity';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { EarningsRule, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalRequest, WithdrawalPayment, AdminAuditLog } from '../entities/earnings.entity';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';
import { InviteController } from './invite.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, PurchaseOrder, EarningsRule, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalRequest, WithdrawalPayment, AdminAuditLog]),
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        secret: cfg.get<string>('auth.jwtSecret'),
        signOptions: { expiresIn: cfg.get<number>('auth.jwtTtlSeconds') + 's' },
      }),
    }),
  ],
  providers: [CommunityService],
  controllers: [CommunityController, InviteController],
  exports: [CommunityService],
})
export class CommunityModule {}
