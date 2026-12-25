import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity('login_nonces')
export class LoginNonce {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true, length: 64 })
  @Index()
  nonce!: string;

  @Column({ type: 'varchar', length: 42, nullable: true })
  walletAddress!: string | null;

  @Column({ type: 'timestamp' })
  expiresAt!: Date;

  @Column({ default: false })
  used!: boolean;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt!: Date;
}
