import { Test, TestingModule } from '@nestjs/testing'
import { ReconciliationScheduler } from '../../src/reconciliation/reconciliation.scheduler'
import { ReconciliationService } from '../../src/reconciliation/reconciliation.service'
import { ReservationService } from '../../src/reservation/reservation.service'
import { PrismaService } from '../../prisma/prisma.service'
import { WhatsAppApiService } from '../../src/whatsapp/whatsapp-api.service'
import { TransactionStatus, ReservationStatus } from '../../src/generated/prisma/enums'

// ─── Factories ───────────────────────────────────────────────────

const makeTransaction = (overrides = {}) => ({
  id: 'tx-1',
  status: TransactionStatus.CONFIRMED,
  reservation: { amount: 50000 },
  senderAccount: {
    user: { phone: '+573001111111', name: 'Alice' },
  },
  receiverAccount: {
    user: { phone: '+573002222222', name: 'Bob' },
  },
  blockchainTransfer: { txHash: 'solana_tx_hash_abc123' },
  ...overrides,
})

const makeExpiredReservation = (overrides = {}) => ({
  id: 'res-1',
  ...overrides,
})

// ─── Setup ───────────────────────────────────────────────────────

describe('ReconciliationScheduler', () => {
  let scheduler: ReconciliationScheduler
  let reconciliationService: jest.Mocked<ReconciliationService>
  let reservationService: jest.Mocked<ReservationService>
  let prisma: jest.Mocked<PrismaService>
  let whatsappApi: jest.Mocked<WhatsAppApiService>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReconciliationScheduler,
        {
          provide: ReconciliationService,
          useValue: {
            reconcilePendingTransfers: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ReservationService,
          useValue: {
            expireReservation: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            transaction: {
              findMany: jest.fn(),
            },
            reservation: {
              findMany: jest.fn().mockResolvedValue([]),
            },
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

    scheduler = module.get(ReconciliationScheduler)
    reconciliationService = module.get(ReconciliationService)
    reservationService = module.get(ReservationService)
    prisma = module.get(PrismaService)
    whatsappApi = module.get(WhatsAppApiService)
  })

  afterEach(() => jest.clearAllMocks())

  // ─── handleReconciliation ─────────────────────────────────────

  describe('handleReconciliation', () => {
    /**
     * TEST 1
     * Ciclo sin transacciones pendientes — no debe enviar notificaciones
     */
    it('should not notify if no transactions were pending', async () => {
      prisma.transaction.findMany = jest.fn().mockResolvedValue([])

      await scheduler.handleReconciliation()

      expect(reconciliationService.reconcilePendingTransfers).toHaveBeenCalledTimes(1)
      expect(whatsappApi.sendMessage).not.toHaveBeenCalled()
    })

    /**
     * TEST 2
     * Transacción pasa a CONFIRMED — notifica a sender y receiver
     */
    it('should notify sender and receiver when transaction is confirmed', async () => {
      const tx = makeTransaction()

      // Primera llamada: transacciones PENDING antes de reconciliar
      // Segunda llamada: transacciones CONFIRMED después de reconciliar
      prisma.transaction.findMany = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'tx-1' }])  // pending before
        .mockResolvedValueOnce([tx])               // confirmed after

      await scheduler.handleReconciliation()

      expect(whatsappApi.sendMessage).toHaveBeenCalledTimes(2)

      // Notificación al receiver
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573002222222',
        expect.stringContaining('Transferencia recibida'),
      )

      // Notificación al sender
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('Transferencia confirmada'),
      )
    })

    /**
     * TEST 3
     * Las notificaciones incluyen el txHash real de Solana
     */
    it('should include txHash in confirmation notifications', async () => {
      const tx = makeTransaction()

      prisma.transaction.findMany = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'tx-1' }])
        .mockResolvedValueOnce([tx])

      await scheduler.handleReconciliation()

      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573001111111',
        expect.stringContaining('solana_tx_hash_abc123'),
      )
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573002222222',
        expect.stringContaining('solana_tx_hash_abc123'),
      )
    })

    /**
     * TEST 4
     * Las notificaciones incluyen el monto correcto
     */
    it('should include correct amount in notifications', async () => {
      const tx = makeTransaction()

      prisma.transaction.findMany = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'tx-1' }])
        .mockResolvedValueOnce([tx])

      await scheduler.handleReconciliation()

      // 50000 formateado como es-CO → "50.000"
      expect(whatsappApi.sendMessage).toHaveBeenCalledWith(
        '+573002222222',
        expect.stringContaining('50'),
      )
    })

    /**
     * TEST 5
     * Si reconcilePendingTransfers lanza error, el scheduler no debe crashear
     */
    it('should not crash if reconciliation throws', async () => {
      prisma.transaction.findMany = jest.fn().mockResolvedValue([{ id: 'tx-1' }])
      reconciliationService.reconcilePendingTransfers.mockRejectedValue(
        new Error('DB connection lost'),
      )

      await expect(scheduler.handleReconciliation()).resolves.not.toThrow()
      expect(whatsappApi.sendMessage).not.toHaveBeenCalled()
    })

    /**
     * TEST 6
     * Transacción sin reservation.amount no debe enviar notificación
     */
    it('should skip notification if reservation amount is missing', async () => {
      const tx = makeTransaction({ reservation: null })

      prisma.transaction.findMany = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'tx-1' }])
        .mockResolvedValueOnce([tx])

      await scheduler.handleReconciliation()

      expect(whatsappApi.sendMessage).not.toHaveBeenCalled()
    })
  })

  // ─── handleExpiredReservations ────────────────────────────────

  describe('handleExpiredReservations', () => {
    /**
     * TEST 7
     * Sin reservas expiradas — no debe llamar expireReservation
     */
    it('should not expire anything if no reservations are overdue', async () => {
      prisma.reservation.findMany = jest.fn().mockResolvedValue([])

      await scheduler.handleExpiredReservations()

      expect(reservationService.expireReservation).not.toHaveBeenCalled()
    })

    /**
     * TEST 8
     * Con reservas expiradas — debe llamar expireReservation por cada una
     */
    it('should expire each overdue reservation', async () => {
      const expired = [
        makeExpiredReservation({ id: 'res-1' }),
        makeExpiredReservation({ id: 'res-2' }),
        makeExpiredReservation({ id: 'res-3' }),
      ]
      prisma.reservation.findMany = jest.fn().mockResolvedValue(expired)

      await scheduler.handleExpiredReservations()

      expect(reservationService.expireReservation).toHaveBeenCalledTimes(3)
      expect(reservationService.expireReservation).toHaveBeenCalledWith('res-1')
      expect(reservationService.expireReservation).toHaveBeenCalledWith('res-2')
      expect(reservationService.expireReservation).toHaveBeenCalledWith('res-3')
    })

    /**
     * TEST 9
     * Si expireReservation falla en una, debe seguir con las demás
     * y no crashear el ciclo completo
     */
    it('should not crash if expireReservation throws on one reservation', async () => {
      const expired = [
        makeExpiredReservation({ id: 'res-1' }),
        makeExpiredReservation({ id: 'res-2' }),
      ]
      prisma.reservation.findMany = jest.fn().mockResolvedValue(expired)

      reservationService.expireReservation
        .mockRejectedValueOnce(new Error('Lock timeout'))
        .mockResolvedValueOnce(undefined)

      // El scheduler envuelve todo en try/catch — no debe lanzar
      await expect(scheduler.handleExpiredReservations()).resolves.not.toThrow()
    })
  })
})