import { Module } from '@nestjs/common'
import { AppController } from './app.controller'
import { AppService } from './app.service'
import { PrismaModule } from 'prisma/prisma.module'
import { TransfersModule } from './transfers/transfers/transfers.module'
import { ReconciliationModule } from './reconciliation/reconciliation.module'
import { ReservationModule } from './reservation/reservation.module'
import { BlockchainModule } from './blockchain/blockchain.module'
import { UsersModule } from './users/users.module'
import { WhatsAppModule } from './whatsapp/whatsapp.module'
import { ScheduleModule } from '@nestjs/schedule'

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    TransfersModule,
    ReconciliationModule,
    ReservationModule,
    BlockchainModule,
    UsersModule,
    WhatsAppModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}