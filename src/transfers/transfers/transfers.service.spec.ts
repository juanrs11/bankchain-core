import { Test, TestingModule } from '@nestjs/testing'
import { TransfersService } from './transfers.service'
import { PrismaService } from '../../../prisma/prisma.service'
import { BLOCKCHAIN_ADAPTER } from '../../blockchain/blockchain.interface'

describe('TransfersService', () => {
  let service: TransfersService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransfersService,
        {
          provide: PrismaService,
          useValue: {
            account: { findUnique: jest.fn() },
            transaction: { create: jest.fn(), update: jest.fn() },
            reservation: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
            blockchainTransfer: { create: jest.fn(), update: jest.fn() },
            $transaction: jest.fn(),
          },
        },
        {
          provide: BLOCKCHAIN_ADAPTER,
          useValue: {
            transfer: jest.fn(),
            mintToUser: jest.fn(),
            checkTransaction: jest.fn(),
          },
        },
      ],
    }).compile()

    service = module.get<TransfersService>(TransfersService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })
})