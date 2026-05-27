import { createTestApp } from '../setup-e2e'
import { UsersService } from '../../src/users/users.service'

describe('User Registration', () => {
  let prisma
  let usersService
  let app

  beforeAll(async () => {
    const setup = await createTestApp()
    app = setup.app
    prisma = setup.prisma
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

  /**
   * TEST 1
   * Registro exitoso — usuario, cuenta y balance creados correctamente
   */
  it('should register user with initial balance and wallet', async () => {
    const result = await usersService.registerFromWhatsApp('+573001234567', 'Alice')

    expect(result.user.phone).toBe('+573001234567')
    expect(result.user.publicKey).toBeDefined()
    expect(result.mintTxHash).toBeDefined()

    // privateKey nunca debe estar en el retorno
    expect((result.user as any).privateKey).toBeUndefined()

    // Balance reflejado en DB
    const account = await prisma.account.findUnique({ where: { id: result.account.id } })
    expect(account.balance).toBe(100_000)
    expect(account.availableBalance).toBe(100_000)

    // privateKey sí guardada en DB (el banco la custodia)
    const user = await prisma.user.findUnique({ where: { id: result.user.id } })
    expect(user.privateKey).toBeDefined()
    expect(user.publicKey).toBe(result.user.publicKey)
  })

  /**
   * TEST 2
   * Registro duplicado — mismo número no puede registrarse dos veces
   */
  it('should reject duplicate phone registration', async () => {
    await usersService.registerFromWhatsApp('+573001234567', 'Alice')

    await expect(
      usersService.registerFromWhatsApp('+573001234567', 'Alice 2'),
    ).rejects.toThrow('already registered')
  })

  /**
   * TEST 3
   * Rollback — si el mint falla, el usuario no debe quedar en DB
   */
  it('should rollback user creation if mint fails', async () => {
    // Sobreescribir el mock para simular fallo de mint
    const originalMint = (usersService as any).blockchain.mintToUser
    ;(usersService as any).blockchain.mintToUser = async () => ({
      success: false,
      error: 'Simulated mint failure',
    })

    await expect(
      usersService.registerFromWhatsApp('+573009999999', 'Bob'),
    ).rejects.toThrow('Wallet funding failed')

    // Verificar rollback completo
    const user = await prisma.user.findUnique({ where: { phone: '+573009999999' } })
    expect(user).toBeNull()

    const accounts = await prisma.account.findMany()
    expect(accounts.length).toBe(0)

    // Restaurar mock original
    ;(usersService as any).blockchain.mintToUser = originalMint
  })

  /**
   * TEST 4
   * findByPhone — retorna usuario con cuentas
   */
  it('should find user by phone with accounts', async () => {
    await usersService.registerFromWhatsApp('+573001111111', 'Charlie')

    const found = await usersService.findByPhone('+573001111111')
    expect(found).not.toBeNull()
    expect(found.accounts.length).toBe(1)
    expect(found.accounts[0].balance).toBe(100_000)
  })
})