import { Test, TestingModule } from '@nestjs/testing'
import { WhatsAppService } from '../../src/whatsapp/whatsapp.service'
import { UsersService } from '../../src/users/users.service'
import { TransfersService } from '../../src/transfers/transfers/transfers.service'
import { WhatsAppApiService } from '../../src/whatsapp/whatsapp-api.service'

// ─── Factories de datos de prueba ────────────────────────────────

// En whatsapp.service.spec.ts — cambiar las factories
const makeUser = (overrides = {}): any => ({
  id: 'user-a',
  name: 'Alice',
  phone: '+573001111111',
  publicKey: 'walletA',
  privateKey: 'mockkey',
  createdAt: new Date(),
  accounts: [
    {
      id: 'account-a',
      userId: 'user-a',
      balance: 100_000,
      availableBalance: 100_000,
      currency: 'COP',
      createdAt: new Date(),
    },
  ],
  ...overrides,
})

const makeReceiver = (overrides = {}): any => ({
  id: 'user-b',
  name: 'Bob',
  phone: '+573002222222',
  publicKey: 'walletB',
  privateKey: 'mockkey',
  createdAt: new Date(),
  accounts: [
    {
      id: 'account-b',
      userId: 'user-b',
      balance: 0,
      availableBalance: 0,
      currency: 'COP',
      createdAt: new Date(),
    },
  ],
  ...overrides,
})


// ─── Setup ───────────────────────────────────────────────────────

describe('WhatsAppService', () => {
  let service: WhatsAppService
  let usersService: jest.Mocked<UsersService>
  let transfersService: jest.Mocked<TransfersService>
  let whatsappApi: jest.Mocked<WhatsAppApiService>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WhatsAppService,
        {
          provide: UsersService,
          useValue: {
            findByPhone: jest.fn(),
            registerFromWhatsApp: jest.fn(),
          },
        },
        {
          provide: TransfersService,
          useValue: {
            transfer: jest.fn(),
          },
        },
        {
          provide: WhatsAppApiService,
          useValue: {
            sendMessage: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile()

    service = module.get(WhatsAppService)
    usersService = module.get(UsersService)
    transfersService = module.get(TransfersService)
    whatsappApi = module.get(WhatsAppApiService)
  })

  // ─── HELP ────────────────────────────────────────────────────────

  describe('HELP', () => {
    it('should send help message', async () => {
      await service.handleMessage('+573001111111', 'ayuda')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Comandos disponibles'),
      )
    })
  })

  // ─── UNKNOWN ─────────────────────────────────────────────────────

  describe('UNKNOWN', () => {
    it('should send unknown command message', async () => {
      await service.handleMessage('+573001111111', 'qué onda')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('No entendí'),
      )
    })
  })

  // ─── REGISTER ────────────────────────────────────────────────────

  describe('REGISTER', () => {
    it('should register new user successfully', async () => {
      usersService.findByPhone.mockResolvedValue(null)
      usersService.registerFromWhatsApp.mockResolvedValue({
        user: { id: 'u1', name: 'Alice', phone: '+573001111111', publicKey: 'walletA' },
        account: { id: 'acc1', currency: 'COP', balance: 100_000 },
        mintTxHash: 'mock_mint_tx',
      })

      await service.handleMessage('+573001111111', 'registrar Alice')

      expect(usersService.registerFromWhatsApp).toHaveBeenCalledWith(
        '+573001111111',
        'Alice',
      )
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Cuenta creada exitosamente'),
      )
    })

    it('should inform user if already registered', async () => {
      usersService.findByPhone.mockResolvedValue(makeUser())

      await service.handleMessage('+573001111111', 'registrar Alice')

      expect(usersService.registerFromWhatsApp).not.toHaveBeenCalled()
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Ya tienes una cuenta'),
      )
    })

    it('should send error message if registration fails', async () => {
      usersService.findByPhone.mockResolvedValue(null)
      usersService.registerFromWhatsApp.mockRejectedValue(
        new Error('Wallet funding failed'),
      )

      await service.handleMessage('+573001111111', 'registrar Alice')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('No pudimos crear tu cuenta'),
      )
    })
  })

  // ─── BALANCE ─────────────────────────────────────────────────────

  describe('BALANCE', () => {
    it('should return balance for registered user', async () => {
      usersService.findByPhone.mockResolvedValue(makeUser())

      await service.handleMessage('+573001111111', 'saldo')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('100'),
      )
    })

    it('should show reserved amount when availableBalance differs from balance', async () => {
      usersService.findByPhone.mockResolvedValue(
        makeUser({
          accounts: [{ id: 'acc', balance: 100_000, availableBalance: 50_000, currency: 'COP' }],
        }),
      )

      await service.handleMessage('+573001111111', 'saldo')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Reservado'),
      )
    })

    it('should prompt registration if user not found', async () => {
      usersService.findByPhone.mockResolvedValue(null)

      await service.handleMessage('+573001111111', 'saldo')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('registrado'),
      )
    })
  })

  // ─── TRANSFER ────────────────────────────────────────────────────

  describe('TRANSFER', () => {
    it('should initiate transfer successfully', async () => {
      usersService.findByPhone
        .mockResolvedValueOnce(makeUser())       // sender
        .mockResolvedValueOnce(makeReceiver())   // receiver

      // Por esto:
      transfersService.transfer.mockResolvedValue({
        transaction: { id: 'tx-123' },
        txHash: 'mock_tx_hash',
      } as any)

      await service.handleMessage('+573001111111', 'enviar 50000 a +573002222222')

      expect(transfersService.transfer).toHaveBeenCalledWith(
        'account-a',
        'account-b',
        50000,
      )
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Transferencia iniciada'),
      )
    })

    it('should reject if sender not registered', async () => {
      usersService.findByPhone.mockResolvedValueOnce(null)

      await service.handleMessage('+573001111111', 'enviar 50000 a +573002222222')

      expect(transfersService.transfer).not.toHaveBeenCalled()
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('registrado'),
      )
    })

    it('should reject if receiver not registered', async () => {
      usersService.findByPhone
        .mockResolvedValueOnce(makeUser())
        .mockResolvedValueOnce(null)

      await service.handleMessage('+573001111111', 'enviar 50000 a +573002222222')

      expect(transfersService.transfer).not.toHaveBeenCalled()
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('no está registrado'),
      )
    })

    it('should reject transfer to self', async () => {
      const user = makeUser()
      usersService.findByPhone
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(user) // mismo usuario

      await service.handleMessage('+573001111111', 'enviar 50000 a +573001111111')

      expect(transfersService.transfer).not.toHaveBeenCalled()
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('ti mismo'),
      )
    })

    it('should send friendly message on insufficient funds', async () => {
      usersService.findByPhone
        .mockResolvedValueOnce(makeUser())
        .mockResolvedValueOnce(makeReceiver())

      transfersService.transfer.mockRejectedValue(
        new Error('Insufficient funds'),
      )

      await service.handleMessage('+573001111111', 'enviar 50000 a +573002222222')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Fondos insuficientes'),
      )
    })

    it('should send generic error on unexpected failure', async () => {
      usersService.findByPhone
        .mockResolvedValueOnce(makeUser())
        .mockResolvedValueOnce(makeReceiver())

      transfersService.transfer.mockRejectedValue(new Error('DB connection lost'))

      await service.handleMessage('+573001111111', 'enviar 50000 a +573002222222')

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('No pudimos procesar'),
      )
    })
  })
})