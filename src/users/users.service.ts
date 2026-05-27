import { Injectable, Inject, ConflictException, InternalServerErrorException } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { BlockchainAdapter } from '../blockchain/blockchain.interface'
import { Keypair } from '@solana/web3.js'

const INITIAL_BALANCE = 100_000 // COP en centavos → 1,000.00 COP

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('BLOCKCHAIN_ADAPTER')
    private readonly blockchain: BlockchainAdapter,
  ) {}

  async findByPhone(phone: string) {
    return this.prisma.user.findUnique({
      where: { phone },
      include: { accounts: true },
    })
  }

  /**
   * Registro completo de usuario vía WhatsApp.
   * 
   * Flujo:
   * 1. Verificar que el número no esté registrado
   * 2. Generar keypair Solana — el banco custodia la privateKey
   * 3. Crear usuario + cuenta en DB (sin balance aún)
   * 4. Mintear tokens on-chain al ATA del usuario
   * 5. Si el mint falla → rollback completo (delete usuario + cuenta)
   * 6. Si el mint pasa → actualizar balances en DB
   */
  async registerFromWhatsApp(phone: string, name: string) {
    // 1. Verificar duplicado
    const existing = await this.prisma.user.findUnique({ where: { phone } })
    if (existing) {
      throw new ConflictException(`Phone ${phone} already registered`)
    }

    // 2. Generar keypair — nunca sale del servidor
    const keypair = Keypair.generate()
    const publicKey = keypair.publicKey.toBase58()
    const privateKey = Buffer.from(keypair.secretKey).toString('base64')

    // 3. Crear usuario y cuenta en DB
    //    Balance en 0 hasta confirmar el mint on-chain
    const { user, account } = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          phone,
          publicKey,
          privateKey,
        },
      })

      const account = await tx.account.create({
        data: {
          userId: user.id,
          currency: 'COP',
          balance: 0,
          availableBalance: 0,
        },
      })

      return { user, account }
    })

    // 4. Mint on-chain — fuera del $transaction de DB
    //    Si falla, hacemos rollback manual
    const mintResult = await this.blockchain.mintToUser(publicKey, INITIAL_BALANCE)

    if (!mintResult.success) {
      // 5. Rollback completo — borrar en orden por foreign keys
      await this.prisma.$transaction(async (tx) => {
        await tx.account.delete({ where: { id: account.id } })
        await tx.user.delete({ where: { id: user.id } })
      })

      throw new InternalServerErrorException(
        `Wallet funding failed: ${mintResult.error ?? 'unknown error'}. User was not created.`,
      )
    }

    // 6. Mint exitoso → reflejar balance en DB
    await this.prisma.account.update({
      where: { id: account.id },
      data: {
        balance: INITIAL_BALANCE,
        availableBalance: INITIAL_BALANCE,
      },
    })

    return {
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        publicKey,
        // privateKey nunca se retorna al cliente
      },
      account: {
        id: account.id,
        currency: 'COP',
        balance: INITIAL_BALANCE,
      },
      mintTxHash: mintResult.txHash,
    }
  }
  async getAccountHistory(phone: string, limit = 5) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
      include: { accounts: true },
    })

    if (!user || user.accounts.length === 0) return null

    const account = user.accounts[0]

    const entries = await this.prisma.ledgerEntry.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        transaction: {
          include: {
            senderAccount: { include: { user: true } },
            receiverAccount: { include: { user: true } },
            blockchainTransfer: true,
          },
        },
      },
    })

    return { account, entries }
  }
}