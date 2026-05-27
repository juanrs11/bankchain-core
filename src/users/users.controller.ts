import { Controller, Post, Body } from '@nestjs/common'
import { UsersService } from './users.service'

class RegisterUserDto {
  name: string
  phone: string
}

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /**
   * Endpoint temporal para pruebas — registra un usuario igual que
   * lo haría WhatsApp pero desde Postman
   */
  @Post('register')
  async register(@Body() dto: RegisterUserDto) {
    return this.usersService.registerFromWhatsApp(dto.phone, dto.name)
  }
}