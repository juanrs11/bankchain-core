import { createTestApp } from '../setup-e2e'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'

// Helper reutilizable — agregar al tope de cada archivo de test afectado
const MOCK_PRIVATE_KEY = Buffer.from(new Uint8Array(64).fill(1)).toString('base64')

describe('Banking E2E - Transfer Flow', () => {
  let prisma
  let transfersService
  let reconciliationService
  let app

  beforeAll(async () => {
    const setup = await createTestApp()
    app = setup.app
    prisma = setup.prisma
    transfersService = app.get(TransfersService)
    reconciliationService = app.get(ReconciliationService)
  })

  beforeEach(async () => {
    // limpiar DB
    await prisma.ledgerEntry.deleteMany()
    await prisma.blockchainTransfer.deleteMany()
    await prisma.reservation.deleteMany()
    await prisma.transaction.deleteMany()
    await prisma.account.deleteMany()
    await prisma.user.deleteMany()
  })

  it('should transfer funds correctly', async () => {
    // crear usuarios
    const senderUser = await prisma.user.create({
      data: {
        name: 'Alice',
        phone: '111',
        publicKey: 'wallet-alice',
        privateKey: MOCK_PRIVATE_KEY, // ← agregar
      },
    })

    const receiverUser = await prisma.user.create({
      data: {
        name: 'Bob',
        phone: '222',
        publicKey: 'wallet-bob',
        privateKey: MOCK_PRIVATE_KEY, // ← agregar
      },
    })

    // crear cuentas
    const senderAccount = await prisma.account.create({
      data: {
        userId: senderUser.id,
        currency: 'COP',
        balance: 100000,
        availableBalance: 100000,
      },
    })

    const receiverAccount = await prisma.account.create({
      data: {
        userId: receiverUser.id,
        currency: 'COP',
        balance: 0,
        availableBalance: 0,
      },
    })

    // ejecutar transferencia
    await transfersService.transfer(
      senderAccount.id,
      receiverAccount.id,
      50000,
    )

    // reconciliar
    await reconciliationService.reconcilePendingTransfers()

    const senderUpdated = await prisma.account.findUnique({
      where: { id: senderAccount.id },
    })

    const receiverUpdated = await prisma.account.findUnique({
      where: { id: receiverAccount.id },
    })

    expect(senderUpdated.balance).toBe(50000)
    expect(receiverUpdated.balance).toBe(50000)

    const ledgerEntries = await prisma.ledgerEntry.findMany()

    expect(ledgerEntries.length).toBe(2)
  })
  it('should reject transfer with insufficient funds', async () => {
  const userA = await prisma.user.create({
    data: { name: 'A', phone: '1', publicKey: 'walletA', privateKey: MOCK_PRIVATE_KEY},
  })

  const userB = await prisma.user.create({
    data: { name: 'B', phone: '2', publicKey: 'walletB', privateKey: MOCK_PRIVATE_KEY},
  })

  const accountA = await prisma.account.create({
    data: {
      userId: userA.id,
      currency: 'COP',
      balance: 1000,
      availableBalance: 1000,
    },
  })

  const accountB = await prisma.account.create({
    data: {
      userId: userB.id,
      currency: 'COP',
      balance: 0,
      availableBalance: 0,
    },
  })

  await expect(
    transfersService.transfer(accountA.id, accountB.id, 5000),
  ).rejects.toThrow()
  })

  afterAll(async () => {
  await app.close()
  })
})