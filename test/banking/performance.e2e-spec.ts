// test/performance/performance.e2e-spec.ts
import { createTestApp } from '../setup-e2e'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'
import { UsersService } from '../../src/users/users.service'

const MOCK_PRIVATE_KEY = Buffer.from(new Uint8Array(64).fill(1)).toString('base64')

// Utilidad para medir tiempo en ms
async function measure<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now()
  const result = await fn()
  const ms = Math.round(performance.now() - start)
  return { result, ms }
}

describe('Performance Metrics', () => {
  let prisma
  let transfersService: TransfersService
  let reconciliationService: ReconciliationService
  let usersService: UsersService
  let app

  beforeAll(async () => {
    const setup = await createTestApp()
    app = setup.app
    prisma = setup.prisma
    transfersService = app.get(TransfersService)
    reconciliationService = app.get(ReconciliationService)
    usersService = app.get(UsersService)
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

  // ─── Helpers ─────────────────────────────────────────────────

  async function createUserWithAccount(name: string, phone: string, balance = 200_000) {
    const user = await prisma.user.create({
      data: { name, phone, publicKey: `wallet-${phone}`, privateKey: MOCK_PRIVATE_KEY },
    })
    const account = await prisma.account.create({
      data: { userId: user.id, currency: 'COP', balance, availableBalance: balance },
    })
    return { user, account }
  }

  // ─── TEST 1: Latencia de Phase 1 (DB transaction) ────────────

  it('should measure Phase 1 (DB transaction) latency', async () => {
    const { account: senderAccount } = await createUserWithAccount('Alice', 'phone-1')
    const { account: receiverAccount } = await createUserWithAccount('Bob', 'phone-2')

    const samples: number[] = []

    for (let i = 0; i < 10; i++) {
      // Limpiar entre iteraciones
      await prisma.ledgerEntry.deleteMany()
      await prisma.blockchainTransfer.deleteMany()
      await prisma.reservation.deleteMany()
      await prisma.transaction.deleteMany()
      await prisma.account.update({
        where: { id: senderAccount.id },
        data: { balance: 200_000, availableBalance: 200_000 }
      })
      await prisma.account.update({
        where: { id: receiverAccount.id },
        data: { balance: 0, availableBalance: 0 }
      })

      const { ms } = await measure(() =>
        transfersService.transfer(senderAccount.id, receiverAccount.id, 10_000)
      )
      samples.push(ms)
    }

    const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
    const min = Math.min(...samples)
    const max = Math.max(...samples)
    const p95 = samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)]

    console.log('\n📊 Phase 1 (DB transaction + blockchain mock) latency:')
    console.log(`   Samples : ${samples.join(', ')} ms`)
    console.log(`   Average : ${avg} ms`)
    console.log(`   Min     : ${min} ms`)
    console.log(`   Max     : ${max} ms`)
    console.log(`   P95     : ${p95} ms`)

    // El Phase 1 con MockBlockchainAdapter debe ser muy rápido
    expect(avg).toBeLessThan(500)
  })

  // ─── TEST 2: Latencia de reconciliación (mock) ────────────────

  it('should measure reconciliation cycle latency', async () => {
    const { account: senderAccount } = await createUserWithAccount('Alice', 'phone-1')
    const { account: receiverAccount } = await createUserWithAccount('Bob', 'phone-2')

    const samples: number[] = []

    for (let i = 0; i < 10; i++) {
      await prisma.ledgerEntry.deleteMany()
      await prisma.blockchainTransfer.deleteMany()
      await prisma.reservation.deleteMany()
      await prisma.transaction.deleteMany()
      await prisma.account.update({
        where: { id: senderAccount.id },
        data: { balance: 200_000, availableBalance: 200_000 }
      })
      await prisma.account.update({
        where: { id: receiverAccount.id },
        data: { balance: 0, availableBalance: 0 }
      })

      await transfersService.transfer(senderAccount.id, receiverAccount.id, 10_000)

      const { ms } = await measure(() =>
        reconciliationService.reconcilePendingTransfers()
      )
      samples.push(ms)
    }

    const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
    const min = Math.min(...samples)
    const max = Math.max(...samples)
    const p95 = samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)]

    console.log('\n📊 Reconciliation cycle latency (mock blockchain):')
    console.log(`   Samples : ${samples.join(', ')} ms`)
    console.log(`   Average : ${avg} ms`)
    console.log(`   Min     : ${min} ms`)
    console.log(`   Max     : ${max} ms`)
    console.log(`   P95     : ${p95} ms`)

    expect(avg).toBeLessThan(300)
  })

  // ─── TEST 3: Latencia end-to-end completa (mock) ──────────────

  it('should measure full end-to-end transfer + reconciliation latency', async () => {
    const { account: senderAccount } = await createUserWithAccount('Alice', 'phone-1')
    const { account: receiverAccount } = await createUserWithAccount('Bob', 'phone-2')

    const samples: number[] = []

    for (let i = 0; i < 10; i++) {
      await prisma.ledgerEntry.deleteMany()
      await prisma.blockchainTransfer.deleteMany()
      await prisma.reservation.deleteMany()
      await prisma.transaction.deleteMany()
      await prisma.account.update({
        where: { id: senderAccount.id },
        data: { balance: 200_000, availableBalance: 200_000 }
      })
      await prisma.account.update({
        where: { id: receiverAccount.id },
        data: { balance: 0, availableBalance: 0 }
      })

      const { ms } = await measure(async () => {
        await transfersService.transfer(senderAccount.id, receiverAccount.id, 10_000)
        await reconciliationService.reconcilePendingTransfers()
      })
      samples.push(ms)
    }

    const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
    const min = Math.min(...samples)
    const max = Math.max(...samples)
    const p95 = samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)]

    console.log('\n📊 Full end-to-end latency (transfer + reconciliation, mock blockchain):')
    console.log(`   Samples : ${samples.join(', ')} ms`)
    console.log(`   Average : ${avg} ms`)
    console.log(`   Min     : ${min} ms`)
    console.log(`   Max     : ${max} ms`)
    console.log(`   P95     : ${p95} ms`)

    // Verificar que la transferencia se completó correctamente
    const sender = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    const receiver = await prisma.account.findUnique({ where: { id: receiverAccount.id } })
    expect(sender.balance).toBe(190_000)
    expect(receiver.balance).toBe(10_000)

    expect(avg).toBeLessThan(800)
  })

  // ─── TEST 4: Throughput — transferencias concurrentes ─────────

  it('should measure throughput under sequential load (10 transfers)', async () => {
    const users: any[] = []
    const accounts: any[] = []

    // Crear 11 usuarios (1 sender + 10 receivers)
    for (let i = 0; i < 11; i++) {
      const user = await prisma.user.create({
        data: { name: `User${i}`, phone: `phone-${i}`, publicKey: `wallet-${i}`, privateKey: MOCK_PRIVATE_KEY },
      })
      const account = await prisma.account.create({
        data: { userId: user.id, currency: 'COP', balance: 500_000, availableBalance: 500_000 },
      })
      users.push(user)
      accounts.push(account)
    }

    const senderAccount = accounts[0]

    const start = performance.now()

    // 10 transferencias secuenciales desde el mismo sender
    for (let i = 1; i <= 10; i++) {
      await transfersService.transfer(senderAccount.id, accounts[i].id, 5_000)
    }

    await reconciliationService.reconcilePendingTransfers()

    const totalMs = Math.round(performance.now() - start)
    const throughput = Math.round((10 / totalMs) * 1000) // transfers per second

    console.log('\n📊 Sequential throughput (10 transfers):')
    console.log(`   Total time   : ${totalMs} ms`)
    console.log(`   Throughput   : ~${throughput} transfers/second`)
    console.log(`   Avg per tx   : ~${Math.round(totalMs / 10)} ms`)

    // Verificar consistencia contable
    const entries = await prisma.ledgerEntry.findMany()
    expect(entries.length).toBe(20) // 10 transfers × 2 entries each

    const senderFinal = await prisma.account.findUnique({ where: { id: senderAccount.id } })
    expect(senderFinal.balance).toBe(500_000 - 10 * 5_000) // 450,000
  })

  // ─── TEST 5: Latencia de registro de usuario ─────────────────

  it('should measure user registration latency (mock mint)', async () => {
    const samples: number[] = []

    for (let i = 0; i < 5; i++) {
      await prisma.account.deleteMany()
      await prisma.user.deleteMany()

      const { ms } = await measure(() =>
        usersService.registerFromWhatsApp(`+5730000000${i}`, `User ${i}`)
      )
      samples.push(ms)
    }

    const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
    const min = Math.min(...samples)
    const max = Math.max(...samples)

    console.log('\n📊 User registration latency (mock mint):')
    console.log(`   Samples : ${samples.join(', ')} ms`)
    console.log(`   Average : ${avg} ms`)
    console.log(`   Min     : ${min} ms`)
    console.log(`   Max     : ${max} ms`)

    expect(avg).toBeLessThan(500)
  })
})