import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from './auth.guard.js';
import { ForgotPasswordDto, LoginDto, RefreshDto, ResetPasswordDto } from './auth.dto.js';
import { AuthService, type Principal } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Post('login') @HttpCode(200)
  login(@Body() body: LoginDto, @Ip() ip: string) {
    return this.auth.login(body.email, body.password, body.code, ip);
  }

  @Public() @Post('refresh') @HttpCode(200)
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @ApiBearerAuth() @Post('logout') @HttpCode(204)
  async logout(@CurrentUser() user: Principal) {
    await this.auth.logout(user.sessionId);
  }

  @Public() @Post('password/forgot') @HttpCode(202)
  async forgot(@Body() body: ForgotPasswordDto, @Ip() ip: string) {
    await this.auth.forgotPassword(body.email, ip);
  }

  @Public() @Post('password/reset') @HttpCode(204)
  async reset(@Body() body: ResetPasswordDto, @Ip() ip: string) {
    await this.auth.resetPassword(body.token, body.password, ip);
  }
}
