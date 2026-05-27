import { Injectable } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { PrismaService } from '../../prisma/prisma.service'
import { ReservationService } from './reservation.service'
import { ReservationStatus } from '../generated/prisma/enums'

@Injectable()
export class ReservationExpirationJob {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reservationService: ReservationService,
  ) {}

  @Cron('*/30 * * * * *') // cada 30 segundos
  async handleExpiredReservations() {
    const now = new Date()

    const expiredReservations = await this.prisma.reservation.findMany({
      where: {
        status: ReservationStatus.PENDING,
        expiresAt: {
          lt: now,
        },
      },
    })

    for (const reservation of expiredReservations) {
      await this.reservationService.expireReservation(reservation.id)
    }
  }
}