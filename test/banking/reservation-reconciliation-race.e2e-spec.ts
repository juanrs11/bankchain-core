import { createTestApp } from '../setup-e2e'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { ReservationService } from '../../src/reservation/reservation.service'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'

const MOCK_PRIVATE_KEY = Buffer.from(new Uint8Array(64).fill(1)).toString('base64')

describe('Reservation vs Reconciliation Race Condition', () => {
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
   * Reservation expira ANTES de que reconciliation corra
   * → reconciliation NO debe acreditar fondos
   * → BlockchainTransfer debe quedar FAILED (no PENDING)
   *    para que el cron no lo reintente en ciclos futuros
   */
  it('should not credit funds if reservation expired before reconciliation', async () => {
    const userA = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: `wallet-${Date.now()}`, privateKey: MOCK_PRIVATE_KEY },
    })
    const userB = await prisma.user.create({
      data: { name: 'Bob', phone: `phone-${Date.now() + 1}`, publicKey: `wallet-${Date.now() + 1}`, privateKey: MOCK_PRIVATE_KEY },
    })
    const senderAccount = await prisma.account.create({
      data: { userId: userA.id, currency: 'COP', balance: 100000, availableBalance: 100000 },
    })
    const receiverAccount = await prisma.account.create({
      data: { userId: userB.id, currency: 'COP', balance: 0, availableBalance: 0 },
    })

    await transfersService.transfer(senderAccount.id, receiverAccount.id, 50000)

    const reservation = await prisma.reservation.findFirst()

    // Expirar primero
    await reservationService.expireReservation(reservation.id)

    // ✅ Verificar que el BlockchainTransfer ya quedó FAILED antes de que corra el cron
    // Este es el fix clave: sin él, el cron lo procesaría igual
    const blockchainTransferAfterExpiry = await prisma.blockchainTransfer.findFirst()
    expect(blockchainTransferAfterExpiry.status).toBe('FAILED')

    // Correr reconciliation (simula confirmación blockchain tardía)
    await reconciliationService.reconcilePendingTransfers()

    const updatedSender = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    const updatedReceiver = await prisma.account.findUnique({ where: { id: receiverAccount.id } })

    // El dinero NO debe moverse — balance real intacto
    expect(updatedSender.balance).toBe(100000)
    expect(updatedReceiver.balance).toBe(0)

    // availableBalance debe estar restaurado (lo hizo expireReservation)
    expect(updatedSender.availableBalance).toBe(100000)

    // No debe existir contabilidad
    const ledgerEntries = await prisma.ledgerEntry.findMany()
    expect(ledgerEntries.length).toBe(0)
  })

  /**
   * TEST 2
   * Reconciliation llega ANTES de que expire la reserva
   * → los fondos SÍ deben moverse correctamente
   * → la expiración posterior no debe revertir nada
   */
  it('should complete transfer if reconciliation runs before expiration', async () => {
    const userA = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: `wallet-${Date.now()}`, privateKey: MOCK_PRIVATE_KEY },
    })
    const userB = await prisma.user.create({
      data: { name: 'Bob', phone: `phone-${Date.now() + 1}`, publicKey: `wallet-${Date.now() + 1}`, privateKey: MOCK_PRIVATE_KEY },
    })
    const senderAccount = await prisma.account.create({
      data: { userId: userA.id, currency: 'COP', balance: 100000, availableBalance: 100000 },
    })
    const receiverAccount = await prisma.account.create({
      data: { userId: userB.id, currency: 'COP', balance: 0, availableBalance: 0 },
    })

    await transfersService.transfer(senderAccount.id, receiverAccount.id, 50000)

    // Reconciliation corre primero (reserva aún PENDING)
    await reconciliationService.reconcilePendingTransfers()

    const reservation = await prisma.reservation.findFirst()

    // Intentar expirar después de que ya fue confirmada — no debe hacer nada
    await reservationService.expireReservation(reservation.id)

    const updatedSender = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    const updatedReceiver = await prisma.account.findUnique({ where: { id: receiverAccount.id } })

    // El dinero SÍ debe haberse movido
    expect(updatedSender.balance).toBe(50000)
    expect(updatedReceiver.balance).toBe(50000)

    // availableBalance del sender: 50000 descontado al reservar, no se restaura
    expect(updatedSender.availableBalance).toBe(50000)

    // La reserva debe estar CONFIRMED, no EXPIRED
    const finalReservation = await prisma.reservation.findUnique({ where: { id: reservation.id } })
    expect(finalReservation.status).toBe('CONFIRMED')

    // Contabilidad intacta
    const ledgerEntries = await prisma.ledgerEntry.findMany()
    expect(ledgerEntries.length).toBe(2)
  })
})