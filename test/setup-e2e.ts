import { Test } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import { AppModule } from '../src/app.module'
import { PrismaService } from '../prisma/prisma.service'

import { BLOCKCHAIN_ADAPTER } from '../src/blockchain/blockchain.interface'
import { MockBlockchainAdapter } from '../src/blockchain/adapters/mock.adapter'

export async function createTestApp() {
  const moduleRefBuilder = Test.createTestingModule({
    imports: [AppModule],
  })

  moduleRefBuilder
    .overrideProvider(BLOCKCHAIN_ADAPTER)
    .useClass(MockBlockchainAdapter)

  const moduleRef = await moduleRefBuilder.compile()

  const app = moduleRef.createNestApplication()
  await app.init()

  const prisma = app.get(PrismaService)

  return { app, prisma }
}