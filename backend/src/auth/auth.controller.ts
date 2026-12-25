import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, IsOptional } from 'class-validator';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './auth.guard';

class NonceDto {
  @IsOptional()
  @IsString()
  address?: string;
}
class LoginDto {
  @IsString()
  address!: string;
  @IsString()
  signature!: string;
  @IsString()
  nonce!: string;
  // 第三阶段：邀请码（可选）。仅首次创建账户时生效，服务端校验。
  @IsOptional()
  @IsString()
  ref?: string;
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  // 1) 请求随机 nonce（可带地址，带了就返回可直接签名的完整消息）
  @Post('nonce')
  nonce(@Body() dto: NonceDto) {
    return this.auth.requestNonce(dto.address);
  }

  // 2) 提交签名，服务端验签 + 防重放，返回 JWT
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.verifyAndLogin(dto.address, dto.signature, dto.nonce, dto.ref);
  }

  // 3) 用 JWT 取当前用户信息（识别已有账户）
  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: any) {
    return this.auth.me(req.user.sub);
  }
}
