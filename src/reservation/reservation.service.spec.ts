import { Test, TestingModule } from '@nestjs/testing'
import { ReservationService } from './reservation.service'
import { PrismaService } from '../../prisma/prisma.service'

describe('ReservationService', () => {
  let service: ReservationService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationService,
        {
          provide: PrismaService,
          useValue: { reservation: { findUnique: jest.fn() }, account: { update: jest.fn() }, transaction: { update: jest.fn() }, $transaction: jest.fn() },
        },
      ],
    }).compile()

    service = module.get<ReservationService>(ReservationService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })
})