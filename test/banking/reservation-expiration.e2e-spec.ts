import { createTestApp } from '../setup-e2e'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { ReservationService } from '../../src/reservation/reservation.service'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'

// Helper reutilizable — agregar al tope de cada archivo de test afectado
const MOCK_PRIVATE_KEY = Buffer.from(new Uint8Array(64).fill(1)).toString('base64')

describe('Reservation Expiration', () => {
  let prisma
  let transfersService
  let reservationService
  let reconciliationService
  let app

  beforeAll(async () => {
    const setup = await createTestApp()
    app = setup.app
    prisma = setup.prisma
    transfersService = setup.app.get(TransfersService)
    reservationService = setup.app.get(ReservationService)
    reconciliationService = setup.app.get(ReconciliationService)
  })

  beforeEach(async () => {
    await prisma.ledgerEntry.deleteMany()
    await prisma.blockchainTransfer.deleteMany()
    await prisma.reservation.deleteMany()
    await prisma.transaction.deleteMany()
    await prisma.account.deleteMany()
    await prisma.user.deleteMany()
  })

  afterAll(async () => {
    await app.close()
  })

  /**
   * TEST 1
   * Expiración básica — sin blockchain transfer pendiente
   * (tx falló antes de llegar a Solana)
   */
  it('should expire reservation and restore availableBalance', async () => {
    const user = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: `wallet-${Date.now()}`, privateKey: MOCK_PRIVATE_KEY},
    })
    const senderAccount = await prisma.account.create({
      data: { userId: user.id, currency: 'COP', balance: 100000, availableBalance: 50000 },
    })
    const transaction = await prisma.transaction.create({
      data: {
        senderAccountId: senderAccount.id,
        receiverAccountId: senderAccount.id,
        status: 'PENDING',
      },
    })
    const reservation = await prisma.reservation.create({
      data: {
        accountId: senderAccount.id,
        transactionId: transaction.id,
        amount: 50000,
        status: 'PENDING',
        expiresAt: new Date(Date.now() - 1000),
      },
    })

    await reservationService.expireReservation(reservation.id)

    const updatedAccount = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    expect(updatedAccount.availableBalance).toBe(100000)

    const updatedReservation = await prisma.reservation.findUnique({ where: { id: reservation.id } })
    expect(updatedReservation.status).toBe('EXPIRED')

    const updatedTransaction = await prisma.transaction.findUnique({ where: { id: transaction.id } })
    expect(updatedTransaction.status).toBe('CANCELLED')
  })

  /**
   * TEST 2
   * Expiración con BlockchainTransfer pendiente
   * → debe marcarse como FAILED para que el cron no lo reintente
   */
  it('should mark BlockchainTransfer as FAILED when reservation expires with pending on-chain tx', async () => {
    const userA = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: `wallet-${Date.now()}`, privateKey: MOCK_PRIVATE_KEY},
    })
    const userB = await prisma.user.create({
      data: { name: 'Bob', phone: `phone-${Date.now() + 1}`, publicKey: `wallet-${Date.now() + 1}`, privateKey: MOCK_PRIVATE_KEY},
    })
    const senderAccount = await prisma.account.create({
      data: { userId: userA.id, currency: 'COP', balance: 100000, availableBalance: 100000 },
    })
    const receiverAccount = await prisma.account.create({
      data: { userId: userB.id, currency: 'COP', balance: 0, availableBalance: 0 },
    })

    // Transfer completo: crea reservation + blockchainTransfer en PENDING
    await transfersService.transfer(senderAccount.id, receiverAccount.id, 50000)

    const reservation = await prisma.reservation.findFirst()
    const blockchainTransferBefore = await prisma.blockchainTransfer.findFirst()

    // Confirmar que el blockchainTransfer está en PENDING antes de expirar
    expect(blockchainTransferBefore.status).toBe('PENDING')

    await reservationService.expireReservation(reservation.id)

    const blockchainTransferAfter = await prisma.blockchainTransfer.findFirst()
    // ✅ Ahora debe estar FAILED — el cron no lo va a tocar
    expect(blockchainTransferAfter.status).toBe('FAILED')

    const updatedAccount = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    expect(updatedAccount.availableBalance).toBe(100000)
  })

  /**
   * TEST 3 — sin cambios en lógica, solo se agrega assertion de idempotencia
   */
  it('reconciliation should be idempotent', async () => {
    const userA = await prisma.user.create({
      data: { name: 'A', phone: '1', publicKey: 'walletA', privateKey: MOCK_PRIVATE_KEY},
    })
    const userB = await prisma.user.create({
      data: { name: 'B', phone: '2', publicKey: 'walletB', privateKey: MOCK_PRIVATE_KEY},
    })
    const senderAccount = await prisma.account.create({
      data: { userId: userA.id, currency: 'COP', balance: 100000, availableBalance: 100000 },
    })
    const receiverAccount = await prisma.account.create({
      data: { userId: userB.id, currency: 'COP', balance: 0, availableBalance: 0 },
    })

    await transfersService.transfer(senderAccount.id, receiverAccount.id, 50000)

    await reconciliationService.reconcilePendingTransfers()
    await reconciliationService.reconcilePendingTransfers()

    const ledgerEntries = await prisma.ledgerEntry.findMany()
    expect(ledgerEntries.length).toBe(2)

    // Idempotencia también aplica a balances
    const updatedSender = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    const updatedReceiver = await prisma.account.findUnique({ where: { id: receiverAccount.id } })
    expect(updatedSender.balance).toBe(50000)
    expect(updatedReceiver.balance).toBe(50000)
  })
})