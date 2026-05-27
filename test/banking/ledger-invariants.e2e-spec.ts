import { createTestApp } from '../setup-e2e'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'

// Helper reutilizable — agregar al tope de cada archivo de test afectado
const MOCK_PRIVATE_KEY = Buffer.from(new Uint8Array(64).fill(1)).toString('base64')

describe('Ledger Invariants', () => {
  let prisma
  let transfersService
  let reconciliationService
  let app

  beforeAll(async () => {
    const setup = await createTestApp()

    app = setup.app
    prisma = setup.prisma
    transfersService = setup.app.get(TransfersService)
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
   * Conservación del dinero del sistema
   *
   * totalBalanceBefore === totalBalanceAfter
   */
  it('should preserve total system balance after transfer', async () => {

    const userA = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: 'walletA', privateKey: MOCK_PRIVATE_KEY},
    })

    const userB = await prisma.user.create({
      data: { name: 'Bob', phone: `phone-${Date.now() + 1}`, publicKey: 'walletB', privateKey: MOCK_PRIVATE_KEY},
    })

    const accountA = await prisma.account.create({
      data: {
        userId: userA.id,
        currency: 'COP',
        balance: 100000,
        availableBalance: 100000,
      },
    })

    const accountB = await prisma.account.create({
      data: {
        userId: userB.id,
        currency: 'COP',
        balance: 50000,
        availableBalance: 50000,
      },
    })

    const totalBefore = accountA.balance + accountB.balance

    await transfersService.transfer(accountA.id, accountB.id, 20000)

    await reconciliationService.reconcilePendingTransfers()

    const updatedA = await prisma.account.findUnique({ where: { id: accountA.id } })
    const updatedB = await prisma.account.findUnique({ where: { id: accountB.id } })

    const totalAfter = updatedA.balance + updatedB.balance

    expect(totalAfter).toBe(totalBefore)
  })

  /**
   * TEST 2
   * Ledger siempre debe tener doble entrada
   *
   * debit + credit entries
   */
  it('should create double-entry ledger records', async () => {

    const userA = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: 'walletA', privateKey: MOCK_PRIVATE_KEY},
    })

    const userB = await prisma.user.create({
      data: { name: 'Bob', phone: `phone-${Date.now() + 1}`, publicKey: 'walletB', privateKey: MOCK_PRIVATE_KEY},
    })

    const accountA = await prisma.account.create({
      data: {
        userId: userA.id,
        currency: 'COP',
        balance: 100000,
        availableBalance: 100000,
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

    await transfersService.transfer(accountA.id, accountB.id, 50000)

    await reconciliationService.reconcilePendingTransfers()

    const ledgerEntries = await prisma.ledgerEntry.findMany()

    expect(ledgerEntries.length).toBe(2)

    const debit = ledgerEntries.find(e => e.type === 'DEBIT')
    const credit = ledgerEntries.find(e => e.type === 'CREDIT')

    expect(debit).toBeDefined()
    expect(credit).toBeDefined()

    expect(debit.amount).toBe(50000)
    expect(credit.amount).toBe(50000)
  })

  /**
   * TEST 3
   * availableBalance nunca puede superar balance
   */
  it('availableBalance should never exceed balance', async () => {

    const user = await prisma.user.create({
      data: { name: 'Alice', phone: `phone-${Date.now()}`, publicKey: 'walletA', privateKey: MOCK_PRIVATE_KEY},
    })

    const account = await prisma.account.create({
      data: {
        userId: user.id,
        currency: 'COP',
        balance: 100000,
        availableBalance: 100000,
      },
    })

    const updated = await prisma.account.findUnique({
      where: { id: account.id },
    })

    expect(updated.availableBalance).toBeLessThanOrEqual(updated.balance)
  })
})