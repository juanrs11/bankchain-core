import { Module } from '@nestjs/common'
import { WhatsAppController } from './whatsapp.controller'
import { WhatsAppService } from './whatsapp.service'
import { WhatsAppApiService } from './whatsapp-api.service'
import { UsersModule } from '../users/users.module'
import { TransfersModule } from '../transfers/transfers/transfers.module'

@Module({
  imports: [UsersModule, TransfersModule],
  controllers: [WhatsAppController],
  providers: [WhatsAppService, WhatsAppApiService],
})
export class WhatsAppModule {}