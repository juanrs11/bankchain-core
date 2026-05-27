import { Injectable, Inject } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { BlockchainAdapter } from '../blockchain/blockchain.interface'
import {
  BlockchainStatus,
  TransactionStatus,
  ReservationStatus,
  LedgerType,
} from '../generated/prisma/enums'

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('BLOCKCHAIN_ADAPTER')
    private readonly blockchain: BlockchainAdapter,
  ) {}

  async reconcilePendingTransfers() {
    const pendingTransfers = await this.prisma.blockchainTransfer.findMany({
      where: {
        status: BlockchainStatus.PENDING,
        txHash: { not: '' },
      },
    })

    for (const transfer of pendingTransfers) {
      const result = await this.blockchain.checkTransaction(transfer.txHash)

      if (result.status === 'pending') {
        // Aún no confirmada — se revisará en el próximo ciclo del cron
        continue
      }

      if (result.status === 'confirmed') {
        await this.handleConfirmed(transfer.id, transfer.transactionId)
      }

      if (result.status === 'failed') {
        await this.handleFailed(transfer.id, transfer.transactionId, result.reason)
      }
    }
  }

  private async handleConfirmed(transferId: string, transactionId: string) {
    await this.prisma.$transaction(async (tx) => {
      const transaction = await tx.transaction.findUnique({
        where: { id: transactionId },
        include: {
          senderAccount: true,
          receiverAccount: true,
        },
      })

      if (!transaction || !transaction.receiverAccount) return

      // Update atómico: solo procede si la reserva sigue PENDING
      // Esto previene la race condition si el cron corre en paralelo
      const updated = await tx.reservation.updateMany({
        where: {
          transactionId,
          status: ReservationStatus.PENDING,
        },
        data: { status: ReservationStatus.CONFIRMED },
      })

      // Si count === 0, otro proceso ya confirmó esta reserva — salir
      if (updated.count === 0) return

      const reservation = await tx.reservation.findUnique({
        where: { transactionId },
      })

      if (!reservation) return

      // Expiración: si llegó tarde, no confirmar
      if (reservation.expiresAt && reservation.expiresAt < new Date()) {
        // Revertir el update atómico que acabamos de hacer
        await tx.reservation.update({
          where: { transactionId },
          data: { status: ReservationStatus.EXPIRED },
        })
        return
      }

      const { senderAccount, receiverAccount } = transaction

      // Double-entry ledger
      await tx.ledgerEntry.createMany({
        data: [
          {
            transactionId,
            accountId: senderAccount.id,
            amount: reservation.amount,
            type: LedgerType.DEBIT,
          },
          {
            transactionId,
            accountId: receiverAccount.id,
            amount: reservation.amount,
            type: LedgerType.CREDIT,
          },
        ],
      })

      // Actualizar balances reales
      await tx.account.update({
        where: { id: senderAccount.id },
        data: { balance: { decrement: reservation.amount } },
      })

      await tx.account.update({
        where: { id: receiverAccount.id },
        data: {
          balance: { increment: reservation.amount },
          availableBalance: { increment: reservation.amount },
        },
      })

      // Confirmar blockchain transfer y transaction
      await tx.blockchainTransfer.update({
        where: { id: transferId },
        data: { status: BlockchainStatus.CONFIRMED, confirmedAt: new Date() },
      })

      await tx.transaction.update({
        where: { id: transactionId },
        data: { status: TransactionStatus.CONFIRMED },
      })
    })
  }

  private async handleFailed(transferId: string, transactionId: string, reason?: string) {
    await this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { transactionId },
      })

      if (!reservation || reservation.status !== ReservationStatus.PENDING) return

      // Liberar fondos reservados
      await tx.account.update({
        where: { id: reservation.accountId },
        data: { availableBalance: { increment: reservation.amount } },
      })

      await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.CANCELLED },
      })

      await tx.blockchainTransfer.update({
        where: { id: transferId },
        data: { status: BlockchainStatus.FAILED },
      })

      await tx.transaction.update({
        where: { id: transactionId },
        data: { status: TransactionStatus.FAILED },
      })
    })
  }
}