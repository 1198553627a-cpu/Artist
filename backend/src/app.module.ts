import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import configuration from './config';
import { AuthModule } from './auth/auth.module';
import { CommunityModule } from './community/community.module';
import { User } from './entities/user.entity';
import { LoginNonce } from './entities/login-nonce.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { EarningsRule, EarningsRuleItem, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalRequest, WithdrawalPayment, AdminAuditLog, PlatformFeeIncome } from './entities/earnings.entity';
import { EarningsModule } from './earnings/earnings.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (cfg: ConfigService): TypeOrmModuleOptions => {
        const url = cfg.get<string>('db.url') || '';
        return {
        type: 'postgres',
        // 托管数据库（Neon / Supabase 等）用一条连接串即可，且必须走 SSL
        ...(url
          ? { url, ssl: { rejectUnauthorized: false } }
          : {
              host: cfg.get<string>('db.host'),
              port: cfg.get<number>('db.port'),
              username: cfg.get<string>('db.user'),
              password: cfg.get<string>('db.password'),
              database: cfg.get<string>('db.database'),
            }),
        entities: [User, LoginNonce, PurchaseOrder, EarningsRule, EarningsRuleItem, EarningsAccount, SettlementBatch, EarningsLedgerEntry, WithdrawalRequest, WithdrawalPayment, AdminAuditLog, PlatformFeeIncome],
        // synchronize 由环境变量控制：开发环境 true 自动建表；生产环境必须设 DB_SYNCHRONIZE=false
        // 并改用 migration 管理表结构，否则可能意外改表丢数据
        synchronize: (cfg.get<string>('db.synchronize') || 'true') === 'true',
        logging: false,
        };
      },
    }),
    AuthModule,
    CommunityModule,
    EarningsModule,
  ],
})
export class AppModule {}
