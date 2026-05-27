import { Test, TestingModule } from '@nestjs/testing'
import { UsersService } from './users.service'
import { PrismaService } from '../../prisma/prisma.service'
import { BLOCKCHAIN_ADAPTER } from '../blockchain/blockchain.interface'

describe('UsersService', () => {
  let service: UsersService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: { user: { findUnique: jest.fn() }, account: { update: jest.fn(), create: jest.fn(), delete: jest.fn() }, $transaction: jest.fn() },
        },
        {
          provide: BLOCKCHAIN_ADAPTER,
          useValue: { mintToUser: jest.fn(), transfer: jest.fn(), checkTransaction: jest.fn() },
        },
      ],
    }).compile()

    service = module.get<UsersService>(UsersService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })
})
