import { Controller, Get, Param } from '@nestjs/common';
import { CommunityService } from './community.service';

// 公开接口：登录前用于展示邀请人用户 ID（不返回钱包等敏感信息）
@Controller('community')
export class InviteController {
  constructor(private community: CommunityService) {}

  @Get('invite/:code')
  invite(@Param('code') code: string) {
    return this.community.resolveInvite(code);
  }
}
