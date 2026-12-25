import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { verifyMessage, getAddress } from 'ethers';
import { randomBytes } from 'crypto';
import { User } from '../entities/user.entity';
import { LoginNonce } from '../entities/login-nonce.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(LoginNonce) private nonces: Repository<LoginNonce>,
    private jwt: JwtService,
    private config: ConfigService,
    private ds: DataSource,
  ) {}

  private get domain(): string {
    return this.config.get<string>('auth.domain') || 'localhost';
  }
  private get chainId(): number {
    return this.config.get<number>('auth.chainId') || 56;
  }

  // 构造 EIP-4361 (Sign-In with Ethereum) 标准消息
  private buildMessage(nonce: string, address: string): string {
    return [
      `${this.domain} wants you to sign in with your Ethereum account:`,
      address,
      '',
      'Sign in to ARTIST community. No transaction and no gas fee.',
      '',
      'URI: ' + (this.config.get<string>('auth.uri') || 'http://' + this.domain),
      'Version: 1',
      'Chain ID: ' + this.chainId,
      'Nonce: ' + nonce,
    ].join('\n');
  }

  // 第一步：客户端请求 nonce
  async requestNonce(address?: string): Promise<{ nonce: string; message: string; expiresAt: Date }> {
    if (address && !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      throw new BadRequestException('invalid address');
    }
    const nonce = 'ARTIST-' + randomBytes(16).toString('hex');
    const ttl = this.config.get<number>('auth.nonceTtlSeconds') || 300;
    const expiresAt = new Date(Date.now() + ttl * 1000);

    const row = this.nonces.create({
      nonce,
      walletAddress: address ? address.toLowerCase() : null,
      expiresAt,
      used: false,
    });
    await this.nonces.save(row);

    const message = address ? this.buildMessage(nonce, getAddress(address)) : '';
    return { nonce, message, expiresAt };
  }

  // 第二步：客户端用钱包签名 message，提交 address + signature + nonce + ref(可选)
  async verifyAndLogin(address: string, signature: string, nonce: string, ref?: string) {
    if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
      throw new BadRequestException('invalid address');
    }
    const checksum = getAddress(address);
    const lower = address.toLowerCase();

    // 事务内原子地取 nonce、验签、建号、绑定邀请关系
    const user = await this.ds.transaction(async (mgr) => {
      const nonceRepo = mgr.getRepository(LoginNonce);
      const row = await nonceRepo.findOne({ where: { nonce }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw new UnauthorizedException('nonce not found');
      if (row.used) throw new UnauthorizedException('nonce already used');
      if (row.expiresAt.getTime() < Date.now()) throw new UnauthorizedException('nonce expired');
      if (row.walletAddress && row.walletAddress !== lower) {
        throw new UnauthorizedException('nonce address mismatch');
      }
      const message = this.buildMessage(nonce, checksum);
      let recovered: string;
      try {
        recovered = verifyMessage(message, signature);
      } catch {
        throw new UnauthorizedException('invalid signature');
      }
      if (recovered.toLowerCase() !== lower) {
        throw new UnauthorizedException('signature address mismatch');
      }
      row.used = true;
      await nonceRepo.save(row);

      const users = mgr.getRepository(User);
      // 钱包地址大小写不敏感匹配：避免同一钱包因存成 checksum/小写两种形式被重复建号
      let existing = await users
        .createQueryBuilder('u')
        .where('LOWER(u.walletAddress) = :lower', { lower })
        .getOne();

      if (existing) {
        // 已有用户：邀请关系一旦建立不可修改（防重复绑定/越权改绑定）
        existing.lastLoginAt = new Date();
        await users.save(existing);
        return existing;
      }

      // 新用户：随机生成邀请码，并直接作为用户 ID（不再使用 A000001 顺序编号）
      const userNo = await this.genInviteCode(mgr);
      const inviteCode = userNo;

      let inviterId: string | null = null;
      let position: string | null = null;

      if (ref) {
        const code = String(ref).trim().toUpperCase();
        // 服务端按邀请码查邀请人，绝不信任前端传来的钱包地址
        const inviter = await users.findOne({ where: { inviteCode: code } });
        if (!inviter) throw new BadRequestException('invalid invite code');
        if (inviter.walletAddress === lower) throw new BadRequestException('cannot invite self');

        // 行锁：同一邀请人并发绑定时串行化，避免两个人都抢到 A 位
        const locked = await users
          .createQueryBuilder('u')
          .setLock('pessimistic_write')
          .where('u.id = :id', { id: inviter.id })
          .getOne();
        if (!locked) throw new BadRequestException('invalid invite code');

        // 数该邀请人名下已占用的直推位
        const used = await users.count({ where: { inviterId: inviter.id } });
        if (locked.isFounder) {
          // 创始人（一号位）：直推不限数量；前两个仍进 A/B 位，第 3 个起为普通直推（position 为 NULL）
          position = used === 0 ? 'A' : used === 1 ? 'B' : null;
        } else {
          // 普通成员：最多两个直推，按绑定先后 A / B
          if (used >= 2) throw new BadRequestException('inviter slots full');
          position = used === 0 ? 'A' : 'B';
        }
        inviterId = inviter.id;
      }

      // 空库首次注册：第一个账户自动成为创始人（一号位）
      const founderCount = await users.count({ where: { isFounder: true } });
      const makeFounder = founderCount === 0;

      const created = users.create({
        walletAddress: lower,
        userNo,
        inviteCode,
        inviterId,
        position,
        placementParentId: inviterId,
        placementPosition: position,
        status: 'active',
        level: 0,
        isFounder: makeFounder,
        lastLoginAt: new Date(),
      });
      await users.save(created);
      return created;
    });

    const payload = { sub: user.id, wallet: user.walletAddress, userNo: user.userNo };
    const accessToken = this.jwt.sign(payload);
    return {
      accessToken,
      user: {
        id: user.id,
        userNo: user.userNo,
        walletAddress: user.walletAddress,
        status: user.status,
        level: user.level,
        inviteCode: user.inviteCode,
        inviterId: user.inviterId,
        position: user.position,
        isFounder: user.isFounder,
        createdAt: user.createdAt,
      },
    };
  }

  // 随机 8 位邀请码（去除 0/O/1/I 等易混淆字符），同时用于 userNo 与 inviteCode
  private async genInviteCode(mgr: EntityManager): Promise<string> {
    const users = mgr.getRepository(User);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 30; i++) {
      const bytes = randomBytes(8);
      let code = '';
      for (let j = 0; j < 8; j++) code += alphabet[bytes[j] % alphabet.length];
      const clash = await users
        .createQueryBuilder('u')
        .where('u.userNo = :code OR u.inviteCode = :code', { code })
        .getOne();
      if (!clash) return code;
    }
    return 'INV' + Date.now().toString(36).toUpperCase().slice(-8);
  }

  async me(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('user not found');
    return {
      id: user.id,
      userNo: user.userNo,
      walletAddress: user.walletAddress,
      status: user.status,
      level: user.level,
      inviteCode: user.inviteCode,
      inviterId: user.inviterId,
      position: user.position,
      isFounder: user.isFounder,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }
}
