// prisma/seed.ts (o la ruta que estés usando)
import 'dotenv/config'
import { PrismaClient } from '../src/generated/prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./dev.db',
})

const prisma = new PrismaClient({ adapter })

async function main() {
    await prisma.user.create({
    data: {
      name: 'Juan Estudiante',
      phone: '+573001112233',
      accounts: {
        create: {
          currency: 'COP',
          balance: 500_000,
          availableBalance: 500_000,
        },
      },
    },
  })
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
