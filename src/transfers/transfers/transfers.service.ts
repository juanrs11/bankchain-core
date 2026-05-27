import { Injectable, BadRequestException } from '@nestjs/common'
import { PrismaService } from '../../../prisma/prisma.service'
import {
  LedgerType,
  TransactionStatus,
  ReservationStatus,
  BlockchainStatus,
} from '../../generated/prisma/enums'
import { Inject } from '@nestjs/common'
import { BlockchainAdapter } from '../../blockchain/blockchain.interface'

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('BLOCKCHAIN_ADAPTER')
    private readonly blockchain: BlockchainAdapter,
  ) {}

  async transfer(
    senderAccountId: string,
    receiverAccountId: string,
    amount: number,
  ) {
    if (amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero')
    }

    const { transaction, senderPublicKey, senderPrivateKey, receiverPublicKey } =
      await this.prisma.$transaction(async (tx) => {

        const sender = await tx.account.findUnique({
          where: { id: senderAccountId },
          include: { user: true },
        })

        const receiver = await tx.account.findUnique({
          where: { id: receiverAccountId },
          include: { user: true },
        })

        if (!sender || !receiver) {
          throw new BadRequestException('Account not found')
        }

        if (!sender.user.publicKey || !receiver.user.publicKey) {
          throw new BadRequestException('Wallet not configured')
        }

        // El banco custodia la privateKey del sender para firmar on-chain
        if (!sender.user.privateKey) {
          throw new BadRequestException('Sender wallet key not available')
        }

        if (sender.currency !== receiver.currency) {
          throw new BadRequestException('Currency mismatch')
        }

        if (sender.availableBalance < amount) {
          throw new BadRequestException('Insufficient funds')
        }

        const transaction = await tx.transaction.create({
          data: {
            senderAccountId: sender.id,
            receiverAccountId: receiver.id,
            status: TransactionStatus.PENDING,
          },
        })

        await tx.reservation.create({
          data: {
            accountId: sender.id,
            transactionId: transaction.id,
            amount,
            status: ReservationStatus.PENDING,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
          },
        })

        await tx.account.update({
          where: { id: sender.id },
          data: {
            availableBalance: { decrement: amount },
          },
        })

        await tx.blockchainTransfer.create({
          data: {
            transactionId: transaction.id,
            txHash: '',
            status: BlockchainStatus.PENDING,
          },
        })

        return {
          transaction,
          senderPublicKey: sender.user.publicKey,
          senderPrivateKey: sender.user.privateKey,  // ← nuevo
          receiverPublicKey: receiver.user.publicKey,
        }
      })

    // Blockchain call FUERA de la transacción de DB
    const result = await this.blockchain.transfer(
      senderPublicKey,
      receiverPublicKey,
      amount,
      senderPrivateKey,  // ← nuevo
    )

    if (!result.success) {
      await this.prisma.$transaction(async (tx) => {
        const reservation = await tx.reservation.findUnique({
          where: { transactionId: transaction.id },
        })

        if (!reservation) return

        await tx.account.update({
          where: { id: reservation.accountId },
          data: {
            availableBalance: { increment: reservation.amount },
          },
        })

        await tx.reservation.update({
          where: { id: reservation.id },
          data: { status: ReservationStatus.CANCELLED },
        })

        await tx.blockchainTransfer.update({
          where: { transactionId: transaction.id },
          data: { status: BlockchainStatus.FAILED },
        })

        await tx.transaction.update({
          where: { id: transaction.id },
          data: { status: TransactionStatus.FAILED },
        })
      })

      return { transaction, txHash: null }  // ← mismo shape, txHash null
    }

    await this.prisma.blockchainTransfer.update({
      where: { transactionId: transaction.id },
      data: {
        txHash: result.txHash!,
        status: BlockchainStatus.PENDING,
      },
    })

    return { transaction, txHash: result.txHash ?? null }  // ← mismo shape

    } 
  }
