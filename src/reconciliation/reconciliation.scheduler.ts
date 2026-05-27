import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { ReconciliationService } from './reconciliation.service'
import { ReservationService } from '../reservation/reservation.service'
import { PrismaService } from '../../prisma/prisma.service'
import { WhatsAppApiService } from '../whatsapp/whatsapp-api.service'
import { ReservationStatus, TransactionStatus } from '../generated/prisma/enums'

@Injectable()
export class ReconciliationScheduler {
  private readonly logger = new Logger(ReconciliationScheduler.name)

  constructor(
    private readonly reconciliationService: ReconciliationService,
    private readonly reservationService: ReservationService,
    private readonly prisma: PrismaService,
    private readonly whatsappApi: WhatsAppApiService,
  ) {}

  /**
   * Corre cada 15 segundos — revisa transferencias pendientes on-chain
   * y las confirma o falla según el estado en Solana
   */
  @Cron(CronExpression.EVERY_10_SECONDS)
  async handleReconciliation() {
    this.logger.debug('Reconciliation cycle started')

    try {
      // Capturar transacciones PENDING antes de reconciliar
      // para saber cuáles se confirman en este ciclo
      const pendingBefore = await this.prisma.transaction.findMany({
        where: { status: TransactionStatus.PENDING },
        select: { id: true },
      })
      const pendingIds = new Set(pendingBefore.map(t => t.id))

      await this.reconciliationService.reconcilePendingTransfers()

      // Buscar cuáles pasaron a CONFIRMED en este ciclo
      if (pendingIds.size > 0) {
        const confirmed = await this.prisma.transaction.findMany({
          where: {
            id: { in: [...pendingIds] },
            status: TransactionStatus.CONFIRMED,
          },
          include: {
            senderAccount: { include: { user: true } },
            receiverAccount: { include: { user: true } },
            reservation: true,
            blockchainTransfer: true,  // ← FALTA ESTO
          },
        })

        for (const tx of confirmed) {
          await this.notifyParticipants(tx)
        }
      }
    } catch (err: any) {
      this.logger.error('Reconciliation cycle failed:', err.message)
    }
  }

  /**
   * Corre cada minuto — expira reservas que superaron su tiempo límite
   */
  // reconciliation.scheduler.ts — handleExpiredReservations
  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredReservations() {
    this.logger.debug('Expiration cycle started')

    try {
      const expired = await this.prisma.reservation.findMany({
        where: {
          status: ReservationStatus.PENDING,
          expiresAt: { lt: new Date() },
        },
        select: { id: true },
      })

      for (const reservation of expired) {
        try {
          // ← try/catch individual por reserva
          await this.reservationService.expireReservation(reservation.id)
          this.logger.warn(`Reservation ${reservation.id} expired`)
        } catch (err: any) {
          // Una reserva fallida no debe detener el resto
          this.logger.error(`Failed to expire reservation ${reservation.id}:`, err.message)
        }
      }
    } catch (err: any) {
      this.logger.error('Expiration cycle failed:', err.message)
    }
  }
  // ─── Notificaciones ───────────────────────────────────────────────

  private async notifyParticipants(tx: any) {
    const amount = tx.reservation?.amount
    if (!amount) return

    const senderPhone = tx.senderAccount?.user?.phone
    const receiverPhone = tx.receiverAccount?.user?.phone
    const senderName = tx.senderAccount?.user?.name
    const receiverName = tx.receiverAccount?.user?.name
    const txHash = tx.blockchainTransfer?.txHash


    // Notificar al receptor
    if (receiverPhone) {
      await this.whatsappApi.sendMessage(
        receiverPhone,
        `💸 *Transferencia recibida*\n\n` +
        `De: ${senderName}\n` +
        `Monto: $${amount.toLocaleString('es-CO')} COP\n` +
        `🔗 Confirmada en Solana\n` +
        `🆔 TX Hash: \`${txHash}\`` +
        `Escribe *saldo* para ver tu balance actualizado.`,
      )
    }

    // Notificar al emisor
    if (senderPhone) {
      await this.whatsappApi.sendMessage(
        senderPhone,
        `✅ *Transferencia confirmada*\n\n` +
        `Para: ${receiverName}\n` +
        `Monto: $${amount.toLocaleString('es-CO')} COP\n` +
        `🔗 Registrada en Solana\n` +
        `🆔 TX Hash: \`${txHash}\``,
      )
    }
  }
}