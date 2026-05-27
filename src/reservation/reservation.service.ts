import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { ReservationStatus, TransactionStatus, BlockchainStatus } from '../generated/prisma/enums'

@Injectable()
export class ReservationService {
  constructor(private readonly prisma: PrismaService) {}

  async expireReservation(reservationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          account: true,
          transaction: {
            include: { blockchainTransfer: true },
          },
        },
      })

      if (!reservation || reservation.status !== ReservationStatus.PENDING) {
        return
      }

      // Liberar fondos reservados
      await tx.account.update({
        where: { id: reservation.accountId },
        data: { availableBalance: { increment: reservation.amount } },
      })

      await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.EXPIRED },
      })

      await tx.transaction.update({
        where: { id: reservation.transactionId },
        data: { status: TransactionStatus.CANCELLED },
      })

      // Si ya existe un blockchainTransfer pendiente (tx enviada a Solana
      // pero aún no confirmada), marcarlo como FAILED para que el
      // ReconciliationService no lo procese en el próximo ciclo
      const blockchainTransfer = reservation.transaction?.blockchainTransfer
      if (
        blockchainTransfer &&
        blockchainTransfer.status === BlockchainStatus.PENDING
      ) {
        await tx.blockchainTransfer.update({
          where: { id: blockchainTransfer.id },
          data: { status: BlockchainStatus.FAILED },
        })
      }
    })
  }
}