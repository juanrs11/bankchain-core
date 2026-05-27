import { Test, TestingModule } from '@nestjs/testing'
import { ReconciliationService } from './reconciliation.service'
import { PrismaService } from '../../prisma/prisma.service'
import { BLOCKCHAIN_ADAPTER } from '../blockchain/blockchain.interface'

describe('ReconciliationService', () => {
  let service: ReconciliationService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReconciliationService,
        {
          provide: PrismaService,
          useValue: { blockchainTransfer: { findMany: jest.fn() }, $transaction: jest.fn() },
        },
        {
          provide: BLOCKCHAIN_ADAPTER,
          useValue: { checkTransaction: jest.fn() },
        },
      ],
    }).compile()

    service = module.get<ReconciliationService>(ReconciliationService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })
})