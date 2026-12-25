import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('purchase_orders')
export class PurchaseOrder {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true, length: 32 })
  @Index()
  orderNo!: string;

  @Column({ type: 'uuid' })
  @Index()
  userId!: string;

  @Column({ type: 'int' })
  targetLevel!: number;

  @Column({ type: 'numeric', precision: 18, scale: 6 })
  amount!: string;

  @Column({ type: 'int', default: 56 })
  chainId!: number;

  @Column({ type: 'varchar', length: 42 })
  tokenAddress!: string;

  @Column({ type: 'varchar', length: 42 })
  recipientAddress!: string;

  @Column({ type: 'varchar', length: 42 })
  payerAddress!: string;

  @Column({ type: 'varchar', length: 66, nullable: true, unique: true })
  transactionHash!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status!: string;

  // 订单成功时的分润资格快照是否已结算：一旦结算，后续任何人升级都不再回头补发该订单的留池份额
  @Column({ type: 'boolean', default: false })
  allocationFinalized!: boolean;

  @Column({ type: 'timestamp' })
  expiresAt!: Date;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
