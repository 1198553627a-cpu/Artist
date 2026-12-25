import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true, length: 20 })
  @Index()
  userNo!: string;

  @Column({ unique: true, length: 42 })
  @Index()
  walletAddress!: string;

  @Column({ default: 'active' })
  status!: string;

  @Column({ type: 'int', default: 0 })
  level!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt!: Date | null;

  // ===== 第三阶段：邀请关系 =====
  // 专属邀请码（唯一，用于邀请链接 ?ref=CODE）
  @Column({ type: 'varchar', length: 16, unique: true, nullable: true })
  @Index()
  inviteCode!: string | null;

  // 邀请人（上级）的用户 ID；根节点为 null
  @Column({ type: 'uuid', nullable: true })
  @Index()
  inviterId!: string | null;

  // 在邀请人名下的位置：A / B；根节点、或创始人的第 3 个及以后直推为 NULL
  @Column({ type: 'varchar', length: 1, nullable: true })
  position!: string | null;

  // Community placement is persisted separately from the direct recommender.
  @Column({ type: 'uuid', nullable: true })
  @Index()
  placementParentId!: string | null;

  @Column({ type: 'varchar', length: 1, nullable: true })
  placementPosition!: string | null;

  // 创始人（一号位）：可无限邀请直接成员，不受 A/B 两个位置限制
  @Column({ type: 'boolean', default: false })
  isFounder!: boolean;
}
