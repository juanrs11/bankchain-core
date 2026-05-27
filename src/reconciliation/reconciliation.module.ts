import { Module } from '@nestjs/common';
import { ReconciliationService } from './reconciliation.service';
import { BlockchainModule } from 'src/blockchain/blockchain.module';
import { PrismaService } from '../../prisma/prisma.service';
import { ReconciliationScheduler } from './reconciliation.scheduler';
import { WhatsAppApiService } from 'src/whatsapp/whatsapp-api.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { ReservationModule } from 'src/reservation/reservation.module';

@Module({
  imports: [BlockchainModule, PrismaModule,ReservationModule],
  providers: [ReconciliationService, PrismaService, ReconciliationScheduler, WhatsAppApiService],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}
