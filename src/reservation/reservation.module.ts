import { Module } from '@nestjs/common'
import { ScheduleModule } from '@nestjs/schedule'
import { PrismaService } from '../../prisma/prisma.service'
import { ReservationService } from './reservation.service'
import { ReservationExpirationJob } from './reservation-expiration.job'

@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [PrismaService, ReservationService, ReservationExpirationJob],
  exports: [ReservationService],
})
export class ReservationModule {}